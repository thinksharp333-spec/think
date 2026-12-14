
import { useCallback, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Book } from "@/lib/db";
import { normalizeSubject } from "@/lib/utils";

interface UseBooksOptions {
    // Keep true for student screens that need offline PDF data.
    // Set false for admin screens that only need book information.
    includeOfflineData?: boolean;
}

const PAGE_SIZE = 100;

export function useBooks(options: UseBooksOptions = {}) {
    const includeOfflineData = options.includeOfflineData ?? true;

    const books = useLiveQuery(
        async () => {
            const result: Book[] = [];

            // Avoid returning PDF blobs and extracted text to admin screens.
            await db.books.each((book) => {
                if (includeOfflineData) {
                    result.push(book);
                } else {
                    const {
                        pdfBlob,
                        extractedText,
                        pageWordCounts,
                        ...metadata
                    } = book;

                    result.push(metadata as Book);
                }
            });

            return result;
        },
        [includeOfflineData]
    );

    const syncingRef = useRef(false);

    const syncLibrary = useCallback(async (): Promise<boolean> => {
        if (syncingRef.current) return false;

        syncingRef.current = true;

        try {
            let page = 1;
            let hasMore = true;

            while (hasMore) {
                const response = await fetch(
                    `/api/books?page=${page}&pageSize=${PAGE_SIZE}`,
                    { cache: "no-store" }
                );

                if (!response.ok) {
                    throw new Error(
                        `Books API error: ${response.status}`
                    );
                }

                const result = await response.json();

                if (result.error) {
                    throw new Error(result.error);
                }

                if (!Array.isArray(result.books)) {
                    throw new Error(
                        "Invalid books response from server."
                    );
                }

                const serverBooks = result.books as any[];

                // Process one page at a time.
                for (const book of serverBooks) {
                    if (book.id === undefined || book.id === null) {
                        console.warn(
                            "[Sync] Skipping a book without an ID:",
                            book.title
                        );
                        continue;
                    }

                    const existingLocal = await db.books.get(book.id);

                    const bookData: Partial<Book> = {
                        title: book.title,
                        fileId: book.fileId,
                        grade: book.grade,
                        pages: book.pages,
                        pdfUrl: book.pdfUrl,
                        level: book.level,
                        subject: normalizeSubject(book.subject),
                        language: book.language,
                        coverUrl: book.coverUrl,
                        avgRating: book.avg_rating || 0,
                        reviewCount: book.review_count || 0,
                    };

                    if (existingLocal) {
                        // Update metadata only.
                        // Existing questions, offline PDFs, extracted text
                        // and page word counts remain untouched.
                        await db.books.update(book.id, bookData);
                    } else {
                        // New books start without quiz questions.
                        // The existing quiz-generation process can populate them.
                        await db.books.put({
                            ...bookData,
                            id: book.id,
                            questions: [],
                        } as Book);
                    }
                }

                hasMore = Boolean(result.hasMore);
                page += 1;

                if (hasMore && serverBooks.length === 0) {
                    throw new Error(
                        "Books pagination returned an empty page while more pages were expected."
                    );
                }
            }

            console.log("[Sync] Library synchronization completed.");
            return true;
        } catch (error: any) {
            console.error("[Sync] Library sync failed:", {
                message: error?.message,
                details: error?.details,
                hint: error?.hint,
                code: error?.code,
            });

            return false;
        } finally {
            syncingRef.current = false;
        }
    }, []);

    const addBook = async (book: Book) => {
        await db.books.add({
            ...book,
            subject: normalizeSubject(book.subject),
        });
    };

    const addBooks = async (newBooks: Book[]) => {
        const normalized = newBooks.map((book) => ({
            ...book,
            subject: normalizeSubject(book.subject),
        }));

        await db.books.bulkAdd(normalized);
    };

    const removeBook = async (id: number) => {
        await db.books.delete(id);
    };

    return {
        books,
        addBook,
        addBooks,
        removeBook,
        syncLibrary,
    };
}
