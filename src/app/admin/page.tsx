"use client";

import { useBooks } from "@/hooks/useBooks";
import { Book, db, User } from "@/lib/db";
import { useState, useEffect, useRef, Fragment } from "react";
import { generateCoverFromPdf } from "@/lib/pdf-utils";
import { useLiveQuery } from "dexie-react-hooks";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Trash2, Plus, BookOpen, GraduationCap, MapPin, Search, Cloud, Download, Loader2, LayoutDashboard, CheckCircle2, ChevronDown, ChevronRight,Users,Upload,FileSpreadsheet} from "lucide-react";
import { Dropdown } from "@/components/dropdown";
import { getDirectDownloadUrl, DriveItem } from "@/lib/google-drive";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { playSound } from "@/lib/sounds";

async function fetchDriveContents(folderId: string): Promise<DriveItem[]> {
    const res = await fetch(`/api/drive?type=contents&folderId=${encodeURIComponent(folderId)}`);
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Drive API error ${res.status}`);
    }
    return res.json();
}

async function fetchDriveItem(fileId: string): Promise<DriveItem> {
    const res = await fetch(`/api/drive?type=item&fileId=${encodeURIComponent(fileId)}`);
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Drive API error ${res.status}`);
    }
    return res.json();
}
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { normalizeSubject } from "@/lib/utils";
import { SCHOOLS_DATA } from "@/lib/schools-data";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Dynamically builds the location hierarchy from SCHOOLS_DATA */
const generateLocationData = () => {
    const data: any = {};
    SCHOOLS_DATA.forEach(school => {
        const state = school.state || 'Maharashtra';
        const district = school.district || 'Unknown';
        const taluka = school.taluka || 'Unknown';
        
        if (!data[state]) data[state] = {};
        if (!data[state][district]) data[state][district] = {};
        if (!data[state][district][taluka]) data[state][district][taluka] = [];
        
        if (data[state][district][taluka].indexOf(school.school_name) === -1) {
             data[state][district][taluka].push(school.school_name);
        }
    });
    return data;
};

const LOCATION_DATA = generateLocationData();

/** Returns true if a quiz is missing or contains dummy placeholder questions */
function isDummyQuiz(questions: any[] | undefined): boolean {
    if (!questions || questions.length === 0) return true;
    return questions.some(
        (q: any) =>
            !q?.question ||
            (typeof q.question === 'string' && (
                q.question.includes("primary topic discussed in the book") ||
                q.question.includes("Placeholder fallback") ||
                q.question.includes("How many pages does this section")  ||
                q.question.includes("What level of difficulty is this book")
            )) ||
            (Array.isArray(q.options) && q.options.join('') === 'ABCD')
    );
}

/**
 * Always routes PDF fetches through the server-side proxy to avoid CORS.
 * The proxy accepts both Google Drive fileIds and full HTTPS URLs.
 */
function getPdfFetchUrl(book: { fileId?: string; pdfUrl?: string }): string {
    if (book.fileId) {
        return `/api/proxy-pdf?fileId=${encodeURIComponent(book.fileId)}`;
    }
    const url = (book.pdfUrl || '').trim();
    if (!url) return '';
    if (url.startsWith('/')) return url; // local file — no proxy needed
    // All external URLs (Supabase, Drive, etc.) → proxy (server-side, no CORS)
    return `/api/proxy-pdf?fileId=${encodeURIComponent(url)}`;
}

function normalizeBookValue(value: unknown): string {
    return String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/\.pdf$/i, "")
        .replace(/\s+/g, " ");
}

function extractDriveFileId(value?: string): string {
    if (!value) return "";

    const input = value.trim();

    if (/^[a-zA-Z0-9_-]{20,}$/.test(input)) {
        return input;
    }

    const patterns = [
        /\/file\/d\/([a-zA-Z0-9_-]+)/,
        /\/folders\/([a-zA-Z0-9_-]+)/,
        /\/d\/([a-zA-Z0-9_-]+)/,
        /[?&]id=([a-zA-Z0-9_-]+)/,
    ];

    for (const pattern of patterns) {
        const match = input.match(pattern);
        if (match?.[1]) return match[1];
    }

    return "";
}

function isDuplicateBook(
    existingBooks: Array<Partial<Book>>,
    newBook: Partial<Book>
): boolean {
    const newFileId =
        newBook.fileId || extractDriveFileId(newBook.pdfUrl);

    return existingBooks.some((existing) => {
        const existingFileId =
            existing.fileId || extractDriveFileId(existing.pdfUrl);

        // First check the original Google Drive file ID.
        if (
            newFileId &&
            existingFileId &&
            newFileId === existingFileId
        ) {
            return true;
        }

        // Then check the book metadata.
        return (
            normalizeBookValue(existing.title) ===
                normalizeBookValue(newBook.title) &&
            normalizeBookValue(existing.level) ===
                normalizeBookValue(newBook.level) &&
            normalizeBookValue(existing.language) ===
                normalizeBookValue(newBook.language) &&
            normalizeBookValue(normalizeSubject(existing.subject)) ===
                normalizeBookValue(normalizeSubject(newBook.subject))
        );
    });
}

async function getCloudBooks(): Promise<Array<Partial<Book>>> {
    if (!supabase) return [];

    const { data, error } = await supabase
        .from("books")
        .select("id, title, fileId, pdfUrl, level, language, subject");

    if (error) {
        throw new Error(
            `Could not check existing cloud books: ${error.message}`
        );
    }

    return (data || []) as Array<Partial<Book>>;
}

async function uploadBookCover(
    pdfBlob: Blob,
    filePrefix: string
): Promise<string> {
    if (!supabase) return "";

    const coverBlob = await generateCoverFromPdf(pdfBlob);

    if (!coverBlob) {
        console.warn("[PDF Cover] Cover generation returned empty.");
        return "";
    }

    const coverName = `covers/${filePrefix}_${Date.now()}.jpg`;

    const { error } = await supabase.storage
        .from("books")
        .upload(coverName, coverBlob, {
            contentType: "image/jpeg",
            upsert: false,
        });

    if (error) {
        throw new Error(`Cover upload failed: ${error.message}`);
    }

    const { data } = supabase.storage
        .from("books")
        .getPublicUrl(coverName);

    return data.publicUrl;
}

/** Extract text + word count from a PDF blob, sampling pages across the whole book */
async function extractTextFromPdf(
    pdfBlob: Blob,
    numPages: number
): Promise<{ text: string; wordCount: number }> {
    const { pdfjs } = await import('react-pdf');
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

    const arrayBuffer = await pdfBlob.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
    const total = numPages || pdf.numPages;

    // Sample strategy: first section + middle + end (up to 20 pages total)
    const pagesToExtract = new Set<number>();
    const firstCount  = Math.min(8, total);
    const middleCount = Math.min(4, total);
    const endCount    = Math.min(4, total);

    for (let i = 1; i <= firstCount; i++) pagesToExtract.add(i);
    const mid = Math.floor(total / 2);
    for (let i = Math.max(1, mid - 2); i <= Math.min(total, mid + 2); i++) pagesToExtract.add(i);
    for (let i = Math.max(1, total - endCount + 1); i <= total; i++) pagesToExtract.add(i);

    let text = '';
    for (const pageNum of Array.from(pagesToExtract).sort((a, b) => a - b)) {
        try {
            const page = await pdf.getPage(pageNum);
            const content = await page.getTextContent();
            text += content.items.map((item: any) => item.str).join(' ') + ' ';
        } catch { /* skip unreadable pages */ }
    }

    const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
    return { text: text.trim(), wordCount };
}

export default function AdminDashboard() {
    console.log('[Admin] Component rendering');
    // const { books, addBook, addBooks, removeBook, syncLibrary } = useBooks();
    const { books, addBook, removeBook, syncLibrary } = useBooks({
    includeOfflineData: false,
});
 type BulkStudent = {
    name: string;
    age: number;
    mobile: string;
    password: string;
    confirmPassword: string;
    school: string;
    district: string;
    grade: string;
    schoolId?: string;
    taluka?: string;
    village?: string;
    favouriteFood: string;
    avatarBaseId?: string;
    currentAvatarUrl?: string;
};

type BulkImportResult = {
    row: number;
    name: string;
    mobile: string;
    status: "success" | "skipped" | "error";
    message: string;
    temporaryPassword?: string;
};

const [studentFile, setStudentFile] = useState<File | null>(null);
const [studentPreview, setStudentPreview] = useState<BulkStudent[]>([]);
const [studentImporting, setStudentImporting] = useState(false);
const [studentResults, setStudentResults] = useState<BulkImportResult[]>([]);
const [studentFileError, setStudentFileError] = useState("");

    const [newBook, setNewBook] = useState<Partial<Book>>({
        title: "",
        grade: "Grade 10",
        pages: 0,
        pdfUrl: "/sample.pdf",
        level: "1",
        subject: "Science",
        language: "English",
        coverUrl: ""
    });

    const [isGeneratingQuestions, setIsGeneratingQuestions] = useState(false);
    const [expandedLangs, setExpandedLangs] = useState<string[]>([]);
    const [expandedLevels, setExpandedLevels] = useState<string[]>([]);

    const toggleLang = (lang: string) => {
        setExpandedLangs(prev => prev.includes(lang) ? prev.filter(l => l !== lang) : [...prev, lang]);
    };

    const toggleLevel = (lang: string, level: string) => {
        const key = `${lang}-${level}`;
        setExpandedLevels(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
    };

    // Google Drive Import State
    const [folderId, setFolderId] = useState("");
    const [scanResults, setScanResults] = useState<Book[]>([]);
    const [scanning, setScanning] = useState(false);
    const [scanStatus, setScanStatus] = useState("");
    const [importing, setImporting] = useState(false);
    const [supabaseStatus, setSupabaseStatus] = useState<'checking' | 'connected' | 'error'>('checking');
    const [storeLocally, setStoreLocally] = useState(false); // Default to FALSE to save storage
    const [scanLevel, setScanLevel] = useState("1");
    const [scanLanguage, setScanLanguage] = useState("English");


    // On mount: sync library from Supabase first so background worker sees existing quizzes
    useEffect(() => {
        async function init() {
            if (!supabase) { setSupabaseStatus('error'); return; }
            try {
                const { error } = await supabase.from('books').select('count', { count: 'exact', head: true });
                if (error) throw error;
                setSupabaseStatus('connected');
            } catch (err) {
                console.error("Supabase connection check failed:", err);
                setSupabaseStatus('error');
            }
            // Pull latest books+quizzes from Supabase into Dexie before background worker fires
            await syncLibrary();
        }
        init();
    }, [syncLibrary]);

    // Background Quiz Generation State
    const [generatingBackgroundTitle, setGeneratingBackgroundTitle] = useState<string | null>(null);
    const isRunningRef = useRef(false);
    const CHUNK_SIZE = 2;

    const processQuizQueue = async () => {
        if (isRunningRef.current) return;
        isRunningRef.current = true;
        try {
            const allBooks = await db.books.toArray();
            const pending = allBooks.filter(b => isDummyQuiz(b.questions));
            console.log(`[BG Quiz] Total books: ${allBooks.length}, Pending quizzes: ${pending.length}`);
            if (pending.length === 0) { setGeneratingBackgroundTitle(null); return; }

            setGeneratingBackgroundTitle(`${pending.length} book${pending.length > 1 ? 's' : ''}`);

            const toFetch = pending.filter(b => !b.extractedText);
            console.log(`[BG Quiz] Books needing PDF extraction: ${toFetch.length}`);
            for (const book of toFetch) {
                try {
                    const targetUrl = getPdfFetchUrl(book);
                    if (!targetUrl) continue;
                    const r = await fetch(targetUrl);
                    if (!r.ok) { console.warn(`[BG Quiz] PDF fetch failed for "${book.title}": ${r.status}`); continue; }
                    const blob = await r.blob();
                    const { text, wordCount } = await extractTextFromPdf(blob, Number(book.pages || 0))
                        .catch(() => ({ text: '', wordCount: 0 }));
                    if (text) {
                        await db.books.update(book.id!, { extractedText: text, extractedWordCount: wordCount });
                        book.extractedText = text;
                        book.extractedWordCount = wordCount;
                        console.log(`[BG Quiz] Extracted ${wordCount} words from "${book.title}"`);
                    }
                } catch (e) { console.warn(`[BG Quiz] PDF error for "${book.title}":`, e); }
            }

            for (let i = 0; i < pending.length; i += CHUNK_SIZE) {
                if (i > 0) await new Promise(r => setTimeout(r, 10000));

                const chunk = pending.slice(i, i + CHUNK_SIZE);
                console.log(`[BG Quiz] Chunk ${Math.floor(i / CHUNK_SIZE) + 1}: ${chunk.map(b => b.title).join(', ')}`);

                const batchPayload = chunk.map(b => ({
                    id: b.id!,
                    title: b.title,
                    grade: b.grade || 'Grade 10',
                    level: b.level || '1',
                    subject: b.subject || 'General',
                    pages: Number(b.pages || 10),
                    wordCount: b.extractedWordCount || 0,
                    text: b.extractedText || '',
                }));

                const res = await fetch('/api/generate-questions-batch', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ books: batchPayload }),
                });

                if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    console.warn(`[BG Quiz] Chunk ${Math.floor(i / CHUNK_SIZE) + 1} failed (${res.status}):`, err.error || 'Unknown Error');
                    continue;
                }

                const { results } = await res.json();
                let saved = 0;
                for (const { id, questions } of (results || [])) {
                    if (!questions?.length || isDummyQuiz(questions)) continue;
                    await db.books.update(id, { questions });
                    try {
                        if (supabase) await supabase.from('books').update({ questions }).eq('id', id);
                    } catch {
                        await db.syncQueue.add({
                            type: 'BOOK_QUIZ',
                            payload: { bookId: id, questions },
                            retryCount: 0,
                            createdAt: Date.now(),
                        });
                    }
                    saved++;
                }
                console.log(`[BG Quiz] Chunk ${Math.floor(i / CHUNK_SIZE) + 1} done — saved ${saved}/${chunk.length}`);
            }

            setGeneratingBackgroundTitle(null);
            console.log('[BG Quiz] Run complete');
        } catch (err: any) {
            console.error('[BG Quiz] Fatal Error:', err.message || err);
        } finally {
            isRunningRef.current = false;
        }
    };

    // Auto-run on mount + every 5 min
    useEffect(() => {
        processQuizQueue();
        const intervalId = setInterval(processQuizQueue, 5 * 60 * 1000);
        return () => clearInterval(intervalId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);



const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!newBook.title?.trim() || !newBook.pages) {
        toast.error("Missing Information", {
            description: "Please enter the book title and number of pages.",
        });
        return;
    }

    const resetBookForm = () => {
        setNewBook({
            title: "",
            grade: "Grade 10",
            pages: 0,
            pdfUrl: "/sample.pdf",
            level: "1",
            subject: "Science",
            language: "English",
            coverUrl: "",
        });
    };

    setIsGeneratingQuestions(true);

    try {
        const manualBook: Partial<Book> = {
            title: newBook.title.trim(),
            fileId: extractDriveFileId(newBook.pdfUrl),
            grade: newBook.grade || "Grade 10",
            pages: Number(newBook.pages),
            pdfUrl: newBook.pdfUrl || "/sample.pdf",
            level: newBook.level || "1",
            subject: normalizeSubject(newBook.subject || "Science"),
            language: newBook.language || "English",
        };

        // 1. Check local and cloud libraries.
        const localBooks = await db.books.toArray();
        const cloudBooks = await getCloudBooks();

        if (
            isDuplicateBook(localBooks, manualBook) ||
            isDuplicateBook(cloudBooks, manualBook)
        ) {
            toast.error("Duplicate Book", {
                description:
                    "This book already exists in your library. Duplicate book was not added.",
                duration: 8000,
                action: {
                    label: "OK",
                    onClick: () => {
                        resetBookForm();
                    },
                },
            });

            return;
        }

        let questions: any[] = [];
        let extractedText = "";
        let wordCount = 0;
        let finalCoverUrl = newBook.coverUrl?.trim() || "";
        let pdfBlob: Blob | null = null;

        // 2. Fetch and validate PDF.
        if (newBook.pdfUrl) {
            const fetchUrl = getPdfFetchUrl({
                fileId: manualBook.fileId,
                pdfUrl: newBook.pdfUrl,
            });

            if (!fetchUrl) {
                throw new Error("Please provide a valid PDF URL.");
            }

            const response = await fetch(fetchUrl);

            if (!response.ok) {
                throw new Error(
                    `PDF download failed. Status: ${response.status}`
                );
            }

            const contentType =
                response.headers.get("content-type") || "";

            pdfBlob = await response.blob();

            if (
                pdfBlob.size === 0 ||
                (
                    contentType &&
                    !contentType.toLowerCase().includes("pdf") &&
                    !contentType.toLowerCase().includes("octet-stream")
                )
            ) {
                throw new Error(
                    "The provided link did not return a valid PDF file."
                );
            }

            // 3. Extract PDF text.
            const extracted = await extractTextFromPdf(
                pdfBlob,
                Number(newBook.pages)
            ).catch((error) => {
                console.error("PDF text extraction failed:", error);
                return { text: "", wordCount: 0 };
            });

            extractedText = extracted.text;
            wordCount = extracted.wordCount;

            // 4. Generate and upload cover.
            if (!finalCoverUrl && supabase) {
                try {
                    finalCoverUrl = await uploadBookCover(
                        pdfBlob,
                        `manual_${Date.now()}`
                    );
                } catch (error) {
                    console.error(
                        "Cover generation/upload failed:",
                        error
                    );
                }
            }
        }

        // 5. Generate quiz questions.
        const quizResponse = await fetch("/api/generate-questions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                text: extractedText,
                wordCount,
                pages: Number(newBook.pages),
                title: manualBook.title,
                grade: manualBook.grade,
                level: manualBook.level,
                subject: manualBook.subject,
            }),
        });

        if (quizResponse.ok) {
            const quizData = await quizResponse.json();
            questions = quizData.questions || [];
        } else {
            console.warn(
                "Quiz generation failed. Book will be added for background quiz generation."
            );
        }

        // 6. Prepare final book.
        const bookData = {
            ...manualBook,
            coverUrl: finalCoverUrl,
            questions,
            extractedText: extractedText || undefined,
            extractedWordCount: wordCount || undefined,
        } as Book;

        // 7. Save to Supabase.
        if (supabase) {
            const { error } = await supabase
                .from("books")
                .insert({
                    title: bookData.title,
                    fileId: bookData.fileId || "",
                    grade: bookData.grade,
                    pages: bookData.pages,
                    pdfUrl: bookData.pdfUrl,
                    level: bookData.level,
                    subject: normalizeSubject(bookData.subject),
                    language: bookData.language,
                    coverUrl: bookData.coverUrl,
                    questions: bookData.questions,
                });

            if (error) {
                throw new Error(
                    `Could not save book to cloud: ${error.message}`
                );
            }
        }

        // 8. Save to local Dexie.
        await addBook(bookData);

        // 9. Clear form after successful registration.
        resetBookForm();

        // 10. Show success notification.

        playSound("success");

// toast.success("Book Added Successfully!", {
//     description: "The book has been added to your library.",
// });
        toast.success("Book Added Successfully!", {
            description: `${bookData.title} has been added to your library.`,
            duration: 4000,
        });

        await syncLibrary();

    } catch (error) {
        console.error("[Add Book] Error:", error);

        toast.error("Book Addition Failed", {
            description:
                error instanceof Error
                    ? error.message
                    : "Failed to add book.",
            duration: 5000,
        });

    } finally {
        setIsGeneratingQuestions(false);
    }
};



    const handleScan = async () => {
        if (!folderId) return;
        setScanning(true);
        setScanResults([]);
        try {
            // Robust folder ID extraction
            let rootId = folderId.trim();
            if (rootId.includes('id=')) {
                rootId = rootId.split('id=')[1].split('&')[0];
            } else if (rootId.includes('/folders/')) {
                rootId = rootId.split('/folders/')[1].split('?')[0].split('/')[0];
            } else if (rootId.includes('/file/d/')) {
                rootId = rootId.split('/file/d/')[1].split('/')[0];
            } else if (rootId.includes('/d/')) {
                rootId = rootId.split('/d/')[1].split('/')[0];
            }

            console.log(`[DriveScan] Extracted Root ID: "${rootId}" from input: "${folderId}"`);
            setScanStatus(`Processing Root ID: ${rootId}...`);

            setScanStatus("Initializing scan...");
            const discoveredBooks: Book[] = [];

            // Metadata Detection Helper
            const detectMetadata = (name: string, depth: number, current: { level?: string, subject?: string, language?: string }) => {
                const nameLower = name.trim().toLowerCase();
                let nextLevel = current.level;
                let nextSubject = current.subject;
                let nextLanguage = current.language;

                // 1. Language Detection (Prioritize Root Labels)
                if (nameLower === "english" || nameLower.includes("english")) nextLanguage = "English";
                else if (nameLower === "hindi" || nameLower.includes("hindi")) nextLanguage = "Hindi";
                else if (nameLower === "marathi" || nameLower.includes("marathi")) {
                    if (nameLower.includes("marathi-english") || nameLower.includes("english")) nextLanguage = "Marathi-English";
                    else nextLanguage = "Marathi";
                }
                else if (nameLower.includes("gujarati")) nextLanguage = "Gujarati";

                // 2. Level Detection (Flexible: Level 4, Grade 4, L4, Level-4, or just "4")
                const levelMatch = name.match(/(?:level|lv|grade|std|class|l|g|lvl)[-\s]*(\d+)/i);
                if (levelMatch) {
                    nextLevel = levelMatch[1];
                } else if (/(\d+)$/.test(name.trim()) && depth < 3) {
                    // Only use suffix numbers for levels if we aren't too deep (to avoid page counts or other numbers)
                    const match = name.trim().match(/(\d+)$/);
                    if (match) nextLevel = match[1];
                }

                // 3. Subject Detection (Non-category folders)
                const isPureCategoryFolder = /^(?:english|hindi|marathi|gujarati|level|grade|std|class|combined|level-\d+)\s*\d*$/i.test(nameLower);
                if (!isPureCategoryFolder && name.trim().length > 3) {
                    nextSubject = name.trim();
                }

                return { level: nextLevel, subject: nextSubject, language: nextLanguage };
            };

            // recursive scan helper
            const crawl = async (currentFolderId: string, depth: number = 0, currentLevel?: string, currentSubject?: string, currentLanguage?: string) => {
                const items = await fetchDriveContents(currentFolderId);

                const folders: DriveItem[] = [];
                const pdfs: DriveItem[] = [];

                items.forEach(item => {
                    const isShortcut = item.mimeType === 'application/vnd.google-apps.shortcut';
                    const mime = isShortcut ? (item as any).shortcutDetails?.targetMimeType : item.mimeType;

                    if (item.mimeType === 'application/vnd.google-apps.folder' || (isShortcut && mime === 'application/vnd.google-apps.folder')) {
                        folders.push(item);
                    } else if (mime === 'application/pdf') {
                        pdfs.push(item);
                    }
                });

                // 1. Process Folders (Recursive + KeyWord Extraction)
                for (const folder of folders) {
                    const isShortcut = folder.mimeType === 'application/vnd.google-apps.shortcut';
                    const targetId = isShortcut ? (folder as any).shortcutDetails?.targetId : folder.id;
                    if (!targetId) continue;

                    let { level: nextLevel, subject: nextSubject, language: nextLanguage } = detectMetadata(folder.name, depth + 1, {
                        level: currentLevel,
                        subject: currentSubject,
                        language: currentLanguage
                    });

                    await crawl(targetId, depth + 1, nextLevel, nextSubject, nextLanguage);
                }

                // 2. Process PDFs (Inherit Metadata)
                for (const pdf of pdfs) {
                    const isShortcut = pdf.mimeType === 'application/vnd.google-apps.shortcut';
                    const pdfId = isShortcut ? (pdf as any).shortcutDetails?.targetId : pdf.id;
                    if (!pdfId) continue;

                    discoveredBooks.push({
                        title: pdf.name.replace(/\.pdf$/i, ""),
                        fileId: pdfId,
                        grade: currentLevel ? `Level ${currentLevel}` : "Level 1",
                        pages: 10,
                        pdfUrl: getDirectDownloadUrl(pdfId),
                        coverUrl: undefined,
                        level: currentLevel || "1",
                        subject: currentSubject || "General",
                        language: currentLanguage || "English"
                    });
                }
            };

            setScanStatus("Resolving root folder...");
            const rootInfo = await fetchDriveItem(rootId);

            // Detect initial metadata from root folder name, using user selections as baseline
            const initialMeta = detectMetadata(rootInfo.name, 0, {
                level: scanLevel || undefined,
                subject: rootInfo.name,
                language: scanLanguage
            });

            await crawl(rootId, 0, initialMeta.level, initialMeta.subject, initialMeta.language);
            setScanResults(discoveredBooks);
            if (discoveredBooks.length === 0) alert("No PDFs found in the specified folder structure.");
        } catch (error: any) {
            console.error("[DriveScan] Error:", error);
            if (error.message.includes("API keys are not supported")) {
                alert("ERROR: The Google Drive folder is likely PRIVATE. \n\nPlease share the folder as 'Anyone with the link can view' and try again.");
            } else if (error.message.includes("API key not valid")) {
                alert("ERROR: The API Key in .env.local is invalid. \n\nPlease ensure it starts with 'AIza...' and you have restarted the server.");
            } else {
                alert(error.message);
            }
        } finally {
            setScanning(false);
            setScanStatus("");
        }
    };

const handleImportAll = async () => {
    if (scanResults.length === 0) return;

    setImporting(true);
    setScanStatus("Checking existing books...");

    let importedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    try {
        // Load existing books only once before importing.
        let localBooks: Array<Partial<Book>> =
            await db.books.toArray();

        let cloudBooks: Array<Partial<Book>> =
            await getCloudBooks();

        // Remove duplicates from the current Drive scan.
        const uniqueResults: Book[] = [];

        for (const item of scanResults) {
            if (isDuplicateBook(uniqueResults, item)) {
                skippedCount++;
                continue;
            }

            uniqueResults.push(item);
        }

        for (let i = 0; i < uniqueResults.length; i++) {
            const book = uniqueResults[i];

            try {
                setScanStatus(
                    `[${i + 1}/${uniqueResults.length}] Checking: ${book.title}...`
                );

                // 1. Check both local and cloud libraries.
                if (
                    isDuplicateBook(localBooks, book) ||
                    isDuplicateBook(cloudBooks, book)
                ) {
                    console.log(
                        `[Import] Skipping duplicate: ${book.title}`
                    );

                    skippedCount++;
                    continue;
                }

                // 2. Fetch PDF through the proxy.
                if (!book.fileId) {
                    throw new Error("Google Drive file ID is missing.");
                }

                const proxyUrl =
                    `/api/proxy-pdf?fileId=${encodeURIComponent(book.fileId)}`;

                const response = await fetch(proxyUrl);

                if (!response.ok) {
                    throw new Error(
                        `PDF download failed: ${response.status}`
                    );
                }

                const contentType =
                    response.headers.get("content-type") || "";

                const pdfBlob = await response.blob();

                if (
                    pdfBlob.size === 0 ||
                    (
                        contentType &&
                        !contentType.toLowerCase().includes("pdf") &&
                        !contentType.toLowerCase().includes("octet-stream")
                    )
                ) {
                    throw new Error("Downloaded file is not a valid PDF.");
                }

                // 3. Extract text for background quiz generation.
                let cachedText = "";
                let cachedWordCount = 0;

                try {
                    const extracted = await extractTextFromPdf(
                        pdfBlob,
                        Number(book.pages || 0)
                    );

                    cachedText = extracted.text;
                    cachedWordCount = extracted.wordCount;
                } catch (error) {
                    console.warn(
                        `[Import] Text extraction failed for ${book.title}:`,
                        error
                    );
                }

                // 4. Generate cover image.
                let finalCoverUrl = book.coverUrl || "";

                if (supabase && !finalCoverUrl) {
                    try {
                        finalCoverUrl = await uploadBookCover(
                            pdfBlob,
                            book.fileId
                        );
                    } catch (error) {
                        // A missing cover should not prevent the book import.
                        console.error(
                            `[Import] Cover upload failed for ${book.title}:`,
                            error
                        );
                    }
                }

                // 5. Upload PDF to Supabase Storage.
                let finalPdfUrl = book.pdfUrl || "";

                if (supabase) {
                    const fileName =
                        `pdfs/${book.fileId}_${Date.now()}.pdf`;

                    const { error: uploadError } = await supabase.storage
                        .from("books")
                        .upload(fileName, pdfBlob, {
                            contentType: "application/pdf",
                            upsert: false,
                        });

                    if (uploadError) {
                        throw new Error(
                            `PDF storage upload failed: ${uploadError.message}`
                        );
                    }

                    const { data } = supabase.storage
                        .from("books")
                        .getPublicUrl(fileName);

                    finalPdfUrl = data.publicUrl;
                }

                const questions: string[] = [];

                // 6. Prepare the cloud database record.
                if (supabase) {
                    const cloudBook = {
                        title: book.title,
                        fileId: book.fileId,
                        grade: book.grade,
                        pages: Number(book.pages || 10),
                        pdfUrl: finalPdfUrl,
                        level: book.level || "1",
                        subject: normalizeSubject(book.subject),
                        language: book.language || "English",
                        coverUrl: finalCoverUrl,
                        questions,
                    };

                    const { error: dbError } = await supabase
                        .from("books")
                        .insert(cloudBook);

                    if (dbError) {
                        throw new Error(
                            `Cloud database save failed: ${dbError.message}`
                        );
                    }

                    cloudBooks.push({
                        ...book,
                        ...cloudBook,
                    });
                }

                // 7. Save the local record after successful cloud save.
                const localBook = {
                    ...book,
                    pdfUrl: finalPdfUrl,
                    coverUrl: finalCoverUrl,
                    questions,
                    extractedText: cachedText || undefined,
                    extractedWordCount:
                        cachedWordCount || undefined,
                    pdfBlob: storeLocally ? pdfBlob : undefined,
                } as Book;

                await db.books.put(localBook);

                localBooks.push(localBook);

                importedCount++;

                console.log(
                    `[Import] Successfully imported: ${book.title}`
                );

            } catch (itemError) {
                console.error(
                    `[Import] Failed to import "${book.title}":`,
                    itemError
                );

                errorCount++;
            }
        }

        // 8. Refresh the library.
        await syncLibrary();

        if (importedCount > 0 || skippedCount > 0) {
            setScanResults([]);
            setFolderId("");
        }

        alert(
            `Import completed.\n\n` +
            `Successfully imported: ${importedCount}\n` +
            `Skipped duplicates: ${skippedCount}\n` +
            `Failed: ${errorCount}\n\n` +
            `New books will receive quizzes through the background quiz generator.`
        );

    } catch (error) {
        console.error("[Import] Fatal error:", error);

        alert(
            "Import failed: " +
            (error instanceof Error ? error.message : "Unknown error")
        );

    } finally {
        setImporting(false);
        setScanStatus("");
    }
};

    const handleClearLibrary = async (global: boolean = false) => {
        const msg = global
            ? "WARNING: This will delete ALL books from both your device AND the Cloud (Supabase). This cannot be undone. Are you sure?"
            : "Are you sure you want to delete ALL books from this device? (Cloud library will remain safe)";

        if (!confirm(msg)) return;

        try {
            setImporting(true); // Reuse loader

            if (global && supabase) {
                console.log("[Admin] Deleting global library from Supabase...");
                const { error } = await supabase
                    .from('books')
                    .delete()
                    .neq('id', 0); // Delete all rows

                if (error) throw error;
                console.log("[Admin] Cloud library cleared.");
            }

            await db.books.clear();
            alert(global ? "Global library cleared successfully!" : "Local library cleared successfully!");
            await syncLibrary();
        } catch (error: any) {
            console.error("Clear failed:", error);
            alert("Failed to clear library: " + error.message);
        } finally {
            setImporting(false);
        }
    };

    const handleClearDownloads = async () => {
        if (!confirm("This will remove all downloaded PDF files from this device to save storage. You will need to download them again for offline reading. Continue?")) return;

        try {
            setImporting(true);
            const allBooks = await db.books.toArray();
            for (const book of allBooks) {
                if (book.pdfBlob) {
                    await db.books.update(book.id!, { pdfBlob: undefined });
                }
            }
            alert("All local downloads cleared. Storage has been freed!");
            await syncLibrary();
        } catch (error: any) {
            console.error("Clear downloads failed:", error);
            alert("Failed to clear downloads: " + error.message);
        } finally {
            setImporting(false);
        }
    };



    // ─── Analytics & Real-time Data ───────────────────────────────────────────
    const [schoolData, setSchoolData] = useState<any[]>([]);
    const [districtData, setDistrictData] = useState<any[]>([]);
    const [allStudents, setAllStudents] = useState<User[]>([]);
    const [loadingAnalytics, setLoadingAnalytics] = useState(true);



    useEffect(() => {
        async function fetchAnalytics() {
            if (!supabase) return;
            setLoadingAnalytics(true);
            try {
                // 1. Top 5 schools by books read — count distinct books per school from all
                //    reading sessions (the old `completed=true` filter was too strict and
                //    matched almost nothing because earning max points on every page is rare).
                const [{ data: allSessions }, { data: userSchoolMap }] = await Promise.all([
                    supabase.from('reading_sessions').select('user_id, book_id'),
                    supabase.from('users').select('id, school').not('school', 'is', null),
                ]);

                if (allSessions && userSchoolMap) {
                    const schoolByUser: Record<string, string> = {};
                    userSchoolMap.forEach(u => { if (u.school) schoolByUser[u.id] = u.school; });

                    // Deduplicate: count distinct book_ids per school so re-reading the same
                    // book doesn't inflate the count.
                    const schoolBooks: Record<string, Set<string>> = {};
                    allSessions.forEach(s => {
                        const school = schoolByUser[s.user_id];
                        if (school && s.book_id) {
                            if (!schoolBooks[school]) schoolBooks[school] = new Set();
                            schoolBooks[school].add(String(s.book_id));
                        }
                    });
                    setSchoolData(
                        Object.entries(schoolBooks)
                            .map(([name, books]) => ({ name, booksRead: books.size }))
                            .sort((a, b) => b.booksRead - a.booksRead)
                            .slice(0, 5)
                    );
                }

                // 2. Total registered users over time (cumulative count by signup date)
                const { data: registrations } = await supabase
                    .from('users')
                    .select('created_at')
                    .order('created_at', { ascending: true });

                if (registrations) {
                    const countByDate: Record<string, number> = {};
                    registrations.forEach(u => {
                        const date = new Date(u.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
                        countByDate[date] = (countByDate[date] || 0) + 1;
                    });
                    let running = 0;
                    setDistrictData(
                        Object.entries(countByDate).map(([date, count]) => {
                            running += count;
                            return { name: date, activeUsers: running };
                        })
                    );
                }

                // 3. Global Students List (Real-time from Supabase)
                // const { data: globalUsers } = await supabase
                //     .from('users')
                //     .select('*')
                //     .order('totalPoints', { ascending: false });
                
                // if (globalUsers) {
                //     setAllStudents(globalUsers as User[]);
                // }
                const { data: globalUsers, error } = await supabase
    .from('users')
    .select('*')
    .eq('role', 'student')
    .eq('is_active', true)
    .order('totalPoints', { ascending: false });

if (error) throw error;

setAllStudents((globalUsers || []) as User[]);
            } catch (err) {
                console.error("Failed to fetch analytics:", err);
            } finally {
                setLoadingAnalytics(false);
            }
        }
        fetchAnalytics();
    }, []);


    // Sort books: Language → Level (numeric) → Subject
    const sortedBooks = [...(books || [])].sort((a, b) => {
        const lang = (a.language || '').localeCompare(b.language || '');
        if (lang !== 0) return lang;
        const lvl = (a.level || '').localeCompare(b.level || '', undefined, { numeric: true });
        if (lvl !== 0) return lvl;
        return (a.subject || '').localeCompare(b.subject || '');
    });

    // Group sorted books by Language and then Level
    const booksByLanguageAndLevel: Record<string, Record<string, Book[]>> = {};
    for (const book of sortedBooks) {
        const lang = book.language || 'Unknown';
        const level = book.level ? `Level ${book.level}` : 'No Level';
        if (!booksByLanguageAndLevel[lang]) booksByLanguageAndLevel[lang] = {};
        if (!booksByLanguageAndLevel[lang][level]) booksByLanguageAndLevel[lang][level] = [];
        booksByLanguageAndLevel[lang][level].push(book);
    }


const handleStudentFile = async (file: File) => {
    setStudentFileError("");
    setStudentResults([]);
    setStudentPreview([]);
    setStudentFile(null);

    try {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });

        const sheetName = workbook.SheetNames[0];

        if (!sheetName) {
            throw new Error("The uploaded file does not contain a worksheet.");
        }

        const worksheet = workbook.Sheets[sheetName];

        const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
            header: 1,
            defval: "",
            blankrows: false,
        });

        const normalize = (value: unknown): string =>
            String(value ?? "")
                .toLowerCase()
                .replace(/\([^)]*\)/g, "")
                .replace(/[^a-z0-9]/g, "");

        // Find the actual header row.
        const headerRowIndex = rawRows.findIndex((row) =>
            row.some((cell) => normalize(cell) === "studentname")
        );

        if (headerRowIndex === -1) {
            throw new Error(
                "Invalid template. Could not find the Student Name column."
            );
        }

        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
            worksheet,
            {
                defval: "",
                blankrows: false,
                range: headerRowIndex,
            }
        );

        const getValue = (
            row: Record<string, unknown>,
            keys: string[]
        ): string => {
            const key = Object.keys(row).find((item) =>
                keys.includes(normalize(item))
            );

            return key ? String(row[key] ?? "").trim() : "";
        };

        const students: BulkStudent[] = [];
        const invalidRows: string[] = [];
        const seenMobiles = new Set<string>();

        rows.forEach((row, index) => {

            // IMPORTANT: Check the original Excel row before converting age.
            // This prevents empty rows from becoming age = 0.
            const hasData = Object.values(row).some(
                (value) => String(value ?? "").trim() !== ""
            );

            // Ignore completely empty Excel rows.
            if (!hasData) return;

            // Preserve actual Excel row number.
            const excelRow = headerRowIndex + index + 2;

            const ageValue = getValue(row, ["age"]);

            const student: BulkStudent = {
                name: getValue(row, ["studentname", "name"]),
                age: ageValue === "" ? NaN : Number(ageValue),
                mobile: getValue(row, [
                    "mobilenumber",
                    "mobile",
                    "phone",
                ]),
                password: getValue(row, ["password"]),
                confirmPassword: getValue(row, [
                    "confirmpassword",
                    "confirmpass",
                ]),
                grade: getValue(row, ["grade", "class", "standard"]),
                district: getValue(row, ["district", "city"]),
                school: getValue(row, ["schoolname", "school"]),
                schoolId: getValue(row, ["schoolid"]) || undefined,
                taluka: getValue(row, ["taluka"]) || undefined,
                village: getValue(row, ["village"]) || undefined,
                favouriteFood: getValue(row, [
                    "favouritefood",
                    "favoritefood",
                ]),
                avatarBaseId:
                    getValue(row, ["avatarbaseid"]) || undefined,
                currentAvatarUrl:
                    getValue(row, ["currentavatarurl"]) || undefined,
            };

            const errors: string[] = [];

            if (!student.name) {
                errors.push("Student Name is required");
            }

            if (
                !Number.isInteger(student.age) ||
                student.age < 1 ||
                student.age > 100
            ) {
                errors.push("Age must be between 1 and 100");
            }

            if (!/^[6-9]\d{9}$/.test(student.mobile)) {
                errors.push("Invalid 10-digit mobile number");
            }

            if (!student.password || student.password.length < 8) {
                errors.push("Password must contain at least 8 characters");
            }

            if (student.password !== student.confirmPassword) {
                errors.push("Passwords do not match");
            }

            if (!student.grade) {
                errors.push("Grade is required");
            }

            if (!student.district) {
                errors.push("District is required");
            }

            if (!student.school) {
                errors.push("School Name is required");
            }

            if (!student.favouriteFood) {
                errors.push("Favourite Food is required");
            }

            if (student.mobile && seenMobiles.has(student.mobile)) {
                errors.push("Duplicate mobile number in uploaded file");
            }

            if (student.mobile) {
                seenMobiles.add(student.mobile);
            }

            if (errors.length > 0) {
                invalidRows.push(
                    `Excel row ${excelRow}: ${errors.join(", ")}`
                );
                return;
            }

            students.push(student);
        });

        if (students.length === 0 && invalidRows.length === 0) {
            throw new Error(
                "The uploaded file does not contain any students."
            );
        }

        if (students.length > 200) {
            throw new Error(
                "You can upload a maximum of 200 students at a time."
            );
        }

        if (invalidRows.length > 0) {
            throw new Error(invalidRows.join("\n"));
        }

        setStudentFile(file);
        setStudentPreview(students);

    } catch (error) {
        setStudentFile(null);
        setStudentPreview([]);

        setStudentFileError(
            error instanceof Error
                ? error.message
                : "Unable to read the file."
        );
    }
};

//
const downloadStudentTemplate = () => {
    const headers = [
        "Student Name",
        "Age",
        "Mobile Number (Required for Login)",
        "Password (Required for Login)",
        "Confirm Password (Required)",
        "Grade",
        "District",
        "School Name",
        "School ID (Optional – use an existing school ID if available)",
        "Taluka",
        "Village",
        "Favourite Food (Required for Password Reset)",
        "Avatar Base ID (Optional)",
        "Current Avatar URL (Optional)",
    ];

    const sampleData = [
        [
            "Aarav Patil",
            10,
            "9876543210",
            "DemoPass123",
            "DemoPass123",
            5,
            "Pune",
            "Sample Public School",
            "SCH-PUN-001",
            "Haveli",
            "Wagholi",
            "Mango",
            "",
            "",
        ],
        [
            "Anaya Shinde",
            11,
            "8765432109",
            "DemoPass123",
            "DemoPass123",
            6,
            "Satara",
            "Demo Zilla Parishad School",
            "",
            "Karad",
            "Malkapur",
            "Poha",
            "",
            "",
        ],
        [
            "Vihaan Jadhav",
            9,
            "7654321098",
            "DemoPass123",
            "DemoPass123",
            4,
            "Nashik",
            "Example English School",
            "SCH-NSK-002",
            "Niphad",
            "Pimpalgaon",
            "Pizza",
            "",
            "",
        ],
        [
            "Ira Kulkarni",
            12,
            "6543210987",
            "DemoPass123",
            "DemoPass123",
            7,
            "Kolhapur",
            "Demo Vidyalaya",
            "",
            "Karveer",
            "Uchgaon",
            "Idli",
            "",
            "",
        ],
        [
            "Reyansh Deshmukh",
            8,
            "9123456789",
            "DemoPass123",
            "DemoPass123",
            3,
            "Pune",
            "Sample Municipal School",
            "SCH-PUN-003",
            "Mulshi",
            "Paud",
            "Dosa",
            "",
            "",
        ],
    ];

    const worksheet = XLSX.utils.aoa_to_sheet([
        ["DIGILIBRARY | BULK STUDENT REGISTRATION"],
        [
            "Enter one student per row. Green headers are mandatory; blue headers are optional. Sample rows are for demonstration only.",
        ],
        headers,
        ...sampleData,
    ]);

    worksheet["!merges"] = [
        {
            s: { r: 0, c: 0 },
            e: { r: 0, c: 13 },
        },
        {
            s: { r: 1, c: 0 },
            e: { r: 1, c: 13 },
        },
    ];

    worksheet["!cols"] = [
        { wch: 22 },
        { wch: 10 },
        { wch: 22 },
        { wch: 25 },
        { wch: 25 },
        { wch: 10 },
        { wch: 18 },
        { wch: 30 },
        { wch: 55 },
        { wch: 18 },
        { wch: 18 },
        { wch: 35 },
        { wch: 25 },
        { wch: 35 },
    ];

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Student Registration"
    );

    XLSX.writeFile(
        workbook,
        "DigiLibrary_Bulk_Student_Registration.xlsx"
    );
};

const handleBulkStudentImport = async () => {
    if (studentPreview.length === 0) {
        setStudentFileError("Please upload a student Excel or CSV file first.");
        return;
    }

    setStudentImporting(true);
    setStudentFileError("");
    setStudentResults([]);

    try {
        const response = await fetch("/api/register/bulk", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                students: studentPreview,
            }),
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Student registration failed.");
        }

        setStudentResults(data.results || []);
    } catch (error) {
        setStudentFileError(
            error instanceof Error ? error.message : "Something went wrong."
        );
    } finally {
        setStudentImporting(false);
    }
};

const downloadStudentResults = () => {
    const successfulStudents = studentResults
        .filter((item) => item.status === "success")
        .map((item) => ({
            Name: item.name,
            Mobile: item.mobile,
            TemporaryPassword: item.temporaryPassword || "",
            Status: item.status,
            Message: item.message,
        }));

    if (successfulStudents.length === 0) {
        setStudentFileError("There are no successful registrations to download.");
        return;
    }

    const worksheet = XLSX.utils.json_to_sheet(successfulStudents);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, worksheet, "Student Results");

    XLSX.writeFile(workbook, "Student_Registration_Results.xlsx");
};
    return (
        <div className="space-y-8">
            {/* ── Header ── */}
            <header className="flex justify-between items-start">
                <div>
                    <h2 className="text-2xl font-bold text-gray-800">Admin Dashboard</h2>
                    <p className="text-gray-500">Welcome back, Admin</p>
                </div>
                <div className="flex items-center gap-3">
                    {generatingBackgroundTitle ? (
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border bg-violet-50 border-violet-200 text-violet-700 text-[10px] font-bold uppercase tracking-wider">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Quiz AI · {generatingBackgroundTitle}
                        </div>
                    ) : (
                        <button
                            onClick={processQuizQueue}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-full border bg-zinc-50 border-zinc-200 text-zinc-600 text-[10px] font-bold uppercase tracking-wider hover:bg-zinc-100 transition-colors"
                        >
                            Generate Quizzes
                        </button>
                    )}
                    <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-[10px] font-bold uppercase tracking-wider ${
                        supabaseStatus === 'connected' ? 'bg-green-50 border-green-200 text-green-700'
                        : supabaseStatus === 'checking' ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}>
                        <div className={`w-1.5 h-1.5 rounded-full ${
                            supabaseStatus === 'connected' ? 'bg-green-500'
                            : supabaseStatus === 'checking' ? 'bg-blue-500 animate-pulse'
                            : 'bg-red-500'
                        }`} />
                        {supabaseStatus === 'connected' ? 'Cloud Sync Active' : supabaseStatus === 'checking' ? 'Connecting...' : 'Cloud Connection Failed'}
                    </div>
                </div>
            </header>

            {/* ── Stats Grid (Moved Up) ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <StatCard icon={<BookOpen className="text-blue-500" />} label="Total Books" value={books?.length || 0} />
                <StatCard icon={<GraduationCap className="text-green-500" />} label="Total Students" value={allStudents.length} />
                <StatCard icon={<MapPin className="text-orange-500" />} label="Schools Reached" value={new Set(allStudents.map(u => u.school).filter(Boolean)).size || 0} />
                <StatCard icon={<MapPin className="text-purple-500" />} label="Cities" value={new Set(allStudents.map(u => u.city).filter(Boolean)).size || 0} />
            </div>

            {/* ── Charts (Moved Up) ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <h3 className="font-semibold mb-6">Top 5 schools vs number of books</h3>
                    <div className="h-[256px] w-full">
                        {loadingAnalytics ? (
                            <div className="h-full flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-blue-500" /></div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={schoolData}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                    <XAxis dataKey="name" fontSize={10} interval={0} angle={-45} textAnchor="end" height={60} />
                                    <YAxis fontSize={12} />
                                    <Tooltip />
                                    <Bar dataKey="booksRead" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                </div>
                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <h3 className="font-semibold mb-6">Total Registered Users Over Time</h3>
                    <div className="h-[256px] w-full">
                        {loadingAnalytics ? (
                            <div className="h-full flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-green-500" /></div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={districtData}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                    <XAxis dataKey="name" fontSize={10} interval="preserveStartEnd" />
                                    <YAxis fontSize={12} allowDecimals={false} />
                                    <Tooltip formatter={(v: number | undefined) => [v ?? 0, 'Total Users']} />
                                    <Line type="monotone" dataKey="activeUsers" name="Total Users" stroke="#10b981" strokeWidth={2} dot={false} />
                                </LineChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                </div>
            </div>



            {/* ── Quick Actions ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <Link href="/admin/analytics" className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow group flex items-center justify-between">
                    <div>
                        <h3 className="font-semibold text-gray-900 group-hover:text-green-600 transition-colors">Analytics</h3>
                        <p className="text-sm text-gray-500 mt-1">View reports & insights</p>
                    </div>
                    <div className="p-3 bg-blue-50 text-blue-600 rounded-lg group-hover:bg-blue-100 transition-colors">
                        <LayoutDashboard className="w-6 h-6" />
                    </div>
                </Link>
            </div>

{/* bulk registration */}
{/* Bulk Student Registration */}
<div className="bg-white rounded-xl shadow-md border p-6 mt-6">
    <div className="flex items-center gap-3 mb-5">
        <div className="bg-blue-100 p-3 rounded-lg">
            <Users className="w-6 h-6 text-blue-600" />
        </div>

        <div>
            <h2 className="text-xl font-bold text-gray-800">
                Bulk Student Registration
            </h2>
            <p className="text-sm text-gray-500">
                Register multiple students using an Excel or CSV file.
            </p>
        </div>
    </div>

    <button
        onClick={downloadStudentTemplate}
        className="flex items-center gap-2 bg-green-600 text-white px-4 py-2 rounded-lg mb-5 hover:bg-green-700"
    >
        <Download className="w-4 h-4" />
        Download Excel Template
    </button>

    <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center">
        <FileSpreadsheet className="w-10 h-10 mx-auto text-gray-400 mb-3" />

        <p className="font-semibold text-gray-700 mb-2">
            Upload Student Excel or CSV File
        </p>

        <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleStudentFile(file);
                e.target.value = "";
            }}
            className="block mx-auto text-sm"
        />

        {studentFile && (
            <p className="text-sm text-green-600 mt-3">
                Selected: {studentFile.name}
            </p>
        )}
    </div>

    {studentFileError && (
        <p className="text-red-600 text-sm mt-4">
            {studentFileError}
        </p>
    )}

    {studentPreview.length > 0 && (
        <div className="mt-6">
            <h3 className="font-bold text-gray-800 mb-3">
                Student Preview ({studentPreview.length})
            </h3>

          <div className="overflow-x-auto">
    <table className="w-full text-sm border">
        <thead className="bg-gray-100">
            <tr>
                <th className="p-3 border">Name</th>
                <th className="p-3 border">Age</th>
                <th className="p-3 border">Mobile</th>
                <th className="p-3 border">Grade</th>
                <th className="p-3 border">District</th>
                <th className="p-3 border">School</th>
                <th className="p-3 border">School ID</th>
                <th className="p-3 border">Taluka</th>
                <th className="p-3 border">Village</th>
                <th className="p-3 border">Favourite Food</th>
            </tr>
        </thead>

        <tbody>
            {studentPreview.map((student, index) => (
                <tr key={`${student.mobile}-${index}`}>
                    <td className="p-3 border">{student.name}</td>
                    <td className="p-3 border">{student.age}</td>
                    <td className="p-3 border">{student.mobile}</td>
                    <td className="p-3 border">{student.grade}</td>
                    <td className="p-3 border">{student.district}</td>
                    <td className="p-3 border">{student.school}</td>
                    <td className="p-3 border">{student.schoolId || "-"}</td>
                    <td className="p-3 border">{student.taluka || "-"}</td>
                    <td className="p-3 border">{student.village || "-"}</td>
                    <td className="p-3 border">{student.favouriteFood}</td>
                </tr>
            ))}
        </tbody>
    </table>
</div>

            <button
                onClick={handleBulkStudentImport}
                disabled={studentImporting}
                className="mt-5 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
                {studentImporting
                    ? "Registering Students..."
                    : `Register ${studentPreview.length} Students`}
            </button>
        </div>
    )}

    {studentResults.length > 0 && (
        <div className="mt-6 border-t pt-5">
            <h3 className="font-bold text-gray-800 mb-3">
                Registration Results
            </h3>

            <div className="flex flex-wrap gap-4 mb-4 text-sm">
                <p className="text-green-700">
                    Registered: {studentResults.filter(r => r.status === "success").length}
                </p>

                <p className="text-yellow-700">
                    Skipped: {studentResults.filter(r => r.status === "skipped").length}
                </p>

                <p className="text-red-700">
                    Failed: {studentResults.filter(r => r.status === "error").length}
                </p>
            </div>

            <button
                onClick={downloadStudentResults}
                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700"
            >
                <Download className="w-4 h-4 inline mr-2" />
                Download Registration Results
            </button>
        </div>
    )}
</div>

            {/* ── Add Book (Manual Upload) ── */}
            <section className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="p-5 border-b border-gray-100 flex items-center gap-2">
                    <Plus className="w-5 h-5 text-blue-500" />
                    <h3 className="text-lg font-bold">Add New Book</h3>
                </div>
                <div className="p-5">
                    <form onSubmit={handleAddBook} className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input
                                type="text"
                                placeholder="Book Title *"
                                className="p-2.5 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                value={newBook.title}
                                onChange={(e) => setNewBook({ ...newBook, title: e.target.value })}
                                required
                            />
                            <input
                                type="text"
                                placeholder="PDF URL or Google Drive Link"
                                className="p-2.5 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                value={newBook.pdfUrl || ''}
                                onChange={(e) => setNewBook({ ...newBook, pdfUrl: e.target.value })}
                            />
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <select
                                className="p-2.5 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                value={newBook.language}
                                onChange={(e) => setNewBook({ ...newBook, language: e.target.value })}
                            >
                                <option value="English">English</option>
                                <option value="Hindi">Hindi</option>
                                <option value="Marathi">Marathi</option>
                                <option value="Marathi-English">Marathi-English</option>
                            </select>
                            <select
                                className="p-2.5 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                value={newBook.level}
                                onChange={(e) => setNewBook({ ...newBook, level: e.target.value })}
                            >
                                <option value="1">Level 1</option>
                                <option value="2">Level 2</option>
                                <option value="3">Level 3</option>
                                <option value="4">Level 4</option>
                            </select>
                            <select
                                className="p-2.5 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                value={newBook.subject}
                                onChange={(e) => setNewBook({ ...newBook, subject: e.target.value })}
                            >
                                <option value="Science">Science</option>
                                <option value="Mathematics">Mathematics</option>
                                <option value="History">History</option>
                            </select>
                            <input
                                type="number"
                                placeholder="Pages *"
                                className="p-2.5 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                value={newBook.pages || ''}
                                onChange={(e) => setNewBook({ ...newBook, pages: Number(e.target.value) })}
                                required
                            />
                        </div>
                        <div className="flex items-center gap-3">
                            <input
                                type="text"
                                placeholder="Cover Image URL (optional)"
                                className="flex-1 p-2.5 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                value={newBook.coverUrl || ''}
                                onChange={(e) => setNewBook({ ...newBook, coverUrl: e.target.value })}
                            />
                            <button
                                type="submit"
                                disabled={isGeneratingQuestions}
                                className="flex items-center gap-2 bg-blue-600 text-white px-6 py-2.5 rounded-lg font-bold hover:bg-blue-700 disabled:opacity-50 transition-all shadow-sm shadow-blue-200 whitespace-nowrap text-sm"
                            >
                                {isGeneratingQuestions ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                                {isGeneratingQuestions ? 'Generating...' : 'Add Book'}
                            </button>
                        </div>
                    </form>
                </div>
            </section>

            {/* ── Google Drive Batch Import ── */}
            <section className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="p-5 border-b border-gray-100 flex justify-between items-center">
                    <h3 className="text-lg font-bold flex items-center gap-2">
                        <Cloud className="w-5 h-5 text-blue-500" />
                        Google Drive Batch Import
                    </h3>
                    <p className="text-xs text-gray-400">Import PDFs and cover images automatically</p>
                </div>
                <div className="p-5 space-y-4">
                    <div className="flex flex-col md:flex-row gap-3">
                        <div className="relative flex-1">
                            <Cloud className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4 pointer-events-none" />
                            <input
                                type="text"
                                placeholder="Paste Google Drive Folder ID or Link..."
                                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500/20 outline-none transition-all text-sm"
                                value={folderId}
                                onChange={(e) => setFolderId(e.target.value)}
                            />
                        </div>
                        <div className="flex gap-2">
                            <select
                                className="p-2.5 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                value={scanLevel}
                                onChange={(e) => setScanLevel(e.target.value)}
                            >
                                <option value="">Auto Level</option>
                                <option value="1">Level 1</option>
                                <option value="2">Level 2</option>
                                <option value="3">Level 3</option>
                                <option value="4">Level 4</option>
                            </select>
                            <select
                                className="p-2.5 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                value={scanLanguage}
                                onChange={(e) => setScanLanguage(e.target.value)}
                            >
                                <option value="English">English</option>
                                <option value="Hindi">Hindi</option>
                                <option value="Marathi">Marathi</option>
                                <option value="Gujarati">Gujarati</option>
                                <option value="Marathi-English">Marathi-English</option>
                            </select>
                        </div>
                        <button
                            onClick={handleScan}
                            disabled={scanning || !folderId}
                            className="bg-blue-600 text-white px-6 py-2.5 rounded-lg font-bold hover:bg-blue-700 disabled:bg-gray-400 transition-all shadow-sm shadow-blue-200 flex items-center gap-2 text-sm whitespace-nowrap"
                        >
                            {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                            Scan Folder
                        </button>
                    </div>
                    <p className="text-[10px] text-gray-400">
                        Tip: If the folder name doesn&apos;t contain the level (e.g. just &quot;Science&quot;), select the starting Level manually above.
                    </p>


                    {scanning && (
                        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-600 flex items-center gap-2 animate-pulse">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>{scanStatus}</span>
                        </div>
                    )}

                    {scanResults.length > 0 && (
                        <div className="space-y-3">
                            <div className="max-h-56 overflow-y-auto border rounded-xl bg-gray-50/50 shadow-inner">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-white border-b sticky top-0 z-10">
                                        <tr>
                                            <th className="p-3 font-bold text-gray-600">Book Name</th>
                                            <th className="p-3 font-bold text-gray-600">Language</th>
                                            <th className="p-3 font-bold text-gray-600 text-center">Level</th>
                                            <th className="p-3 font-bold text-gray-600">Subject</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {scanResults.map((book, idx) => (
                                            <tr key={idx} className="hover:bg-blue-50/30 transition-colors">
                                                <td className="p-3 font-medium text-gray-900">{book.title}</td>
                                                <td className="p-3">
                                                    <span className="px-2 py-0.5 bg-gray-100 rounded-full text-[10px]">{book.language}</span>
                                                </td>
                                                <td className="p-3 text-center">
                                                    <span className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded-full font-bold">L{book.level}</span>
                                                </td>
                                                <td className="p-3 text-gray-500 italic">{book.subject}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="flex items-center justify-between p-4 bg-blue-50 rounded-lg border border-blue-100">
                                <div className="flex items-center gap-4">
                                    <p className="text-sm text-blue-700">
                                        Found <strong>{scanResults.length}</strong> books.
                                    </p>
                                    <label className="flex items-center gap-2 text-xs font-medium text-blue-700 cursor-pointer">
                                        <button
                                            type="button"
                                            onClick={() => setStoreLocally(!storeLocally)}
                                            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${storeLocally ? 'bg-blue-600' : 'bg-gray-200'}`}
                                        >
                                            <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${storeLocally ? 'translate-x-4' : 'translate-x-0'}`} />
                                        </button>
                                        Store Offline
                                    </label>
                                </div>
                                <button
                                    onClick={handleImportAll}
                                    disabled={importing}
                                    className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 flex items-center gap-2 shadow-sm text-sm font-bold disabled:opacity-50"
                                >
                                    {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                                    {importing ? scanStatus || 'Importing...' : 'Import All'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Migration Hub */}
                <div className="px-5 py-6 border-t border-blue-100 bg-blue-50/20">
                    <div className="flex flex-col md:flex-row justify-between items-center gap-4">
                        <div className="space-y-1">
                            <h4 className="text-sm font-bold text-blue-900 flex items-center gap-2">
                                <Cloud className="w-4 h-4 text-blue-600" />
                                Magic Migration Hub
                            </h4>
                            <p className="text-[10px] text-blue-500 max-w-sm">
                                Clears the current library (Cloud & Local) and performs a deep recursive scan of the Root Drive folder to auto-populate the entire platform.
                            </p>
                        </div>
                        <button 
                            onClick={() => {
                                const rootFolderId = "1ja2zembV0wp_QvVwFx5LV98_HxGU3rTX";
                                if (confirm("⚠️ FULL RESET: Delete all current books and re-import EVERYTHING from the Root Drive folder?\n\nThis will take several minutes.")) {
                                    setFolderId(rootFolderId);
                                    handleClearLibrary(true).then(() => {
                                        setTimeout(() => {
                                            handleScan();
                                        }, 1000);
                                    });
                                }
                            }}
                            disabled={scanning || importing}
                            className="bg-indigo-600 text-white px-5 py-2.5 rounded-lg text-xs font-black uppercase tracking-widest hover:bg-indigo-700 disabled:bg-gray-400 shadow-lg shadow-indigo-100 transition-all flex items-center gap-2"
                        >
                            <Trash2 className="w-3.5 h-3.5" />
                            Reset & Re-import Entire Drive
                        </button>
                    </div>
                </div>

                {/* Danger Zone */}
                <div className="px-5 py-4 border-t border-red-100 bg-red-50/30 flex flex-wrap items-center gap-3">
                    <span className="text-xs font-bold text-red-400 uppercase tracking-wider mr-1">Danger Zone:</span>
                    <button onClick={() => handleClearLibrary(false)} disabled={importing}
                        className="text-xs flex items-center gap-1.5 bg-white text-red-600 px-3 py-1.5 rounded-lg hover:bg-red-50 transition-colors border border-red-200 disabled:opacity-50">
                        <Trash2 className="w-3 h-3" /> Clear Local Cache
                    </button>
                    <button onClick={handleClearDownloads} disabled={importing}
                        className="text-xs flex items-center gap-1.5 bg-white text-orange-600 px-3 py-1.5 rounded-lg hover:bg-orange-50 transition-colors border border-orange-200 disabled:opacity-50">
                        <Download className="w-3 h-3 rotate-180" /> Clear Downloads
                    </button>
                    <button onClick={() => handleClearLibrary(true)} disabled={importing}
                        className="text-xs flex items-center gap-1.5 bg-red-600 text-white px-3 py-1.5 rounded-lg hover:bg-red-700 transition-colors shadow-sm disabled:opacity-50">
                        <Cloud className="w-3 h-3" /> Reset Global Library
                    </button>
                </div>
            </section>

            {/* ── Book Library (Nested Accordions) ── */}
            <section className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="p-5 border-b border-gray-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <BookOpen className="w-5 h-5 text-gray-500" />
                        <h3 className="text-lg font-bold">Library</h3>
                        <span className="ml-1 px-2 py-0.5 bg-gray-100 text-gray-500 rounded-full text-xs font-bold">{sortedBooks.length}</span>
                    </div>
                </div>
                
                <div className="divide-y divide-gray-100">
                    {sortedBooks.length === 0 ? (
                        <div className="p-10 text-center text-gray-400 text-sm">No books yet. Add one above.</div>
                    ) : (
                        Object.entries(booksByLanguageAndLevel).map(([lang, levels]) => (
                            <div key={lang} className="overflow-hidden">
                                <button 
                                    onClick={() => toggleLang(lang)}
                                    className="w-full flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100 transition-colors border-b border-gray-100"
                                >
                                    <div className="flex items-center gap-3">
                                        {expandedLangs.includes(lang) ? <ChevronDown className="w-5 h-5 text-slate-500" /> : <ChevronRight className="w-5 h-5 text-slate-400" />}
                                        <span className="font-black text-sm uppercase tracking-widest text-slate-800">{lang}</span>
                                    </div>
                                    <span className="px-2 py-0.5 bg-slate-200 text-slate-600 rounded-full text-[10px] font-black">
                                        {Object.values(levels).flat().length}
                                    </span>
                                </button>
                                
                                {expandedLangs.includes(lang) && (
                                    <div className="bg-white">
                                        {Object.entries(levels).map(([level, books]) => (
                                            <div key={`${lang}-${level}`} className="border-b border-gray-50 last:border-0">
                                                <button 
                                                    onClick={() => toggleLevel(lang, level)}
                                                    className="w-full flex items-center justify-between p-4 pl-10 hover:bg-blue-50/30 transition-colors"
                                                >
                                                    <div className="flex items-center gap-2">
                                                        {expandedLevels.includes(`${lang}-${level}`) ? <ChevronDown className="w-4 h-4 text-blue-500" /> : <ChevronRight className="w-4 h-4 text-blue-300" />}
                                                        <span className="font-bold text-gray-700 text-sm">{level}</span>
                                                    </div>
                                                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tight">{books.length} items</span>
                                                </button>
                                                
                                                {expandedLevels.includes(`${lang}-${level}`) && (
                                                    <div className="pl-16 pr-4 pb-4 overflow-x-auto">
                                                        <table className="w-full text-xs text-left border-t border-gray-100 mt-1">
                                                            <thead className="text-gray-400 font-black uppercase tracking-tighter">
                                                                <tr>
                                                                    <th className="py-3 pr-4">Title</th>
                                                                    <th className="py-3 px-4">Subject</th>
                                                                    <th className="py-3 px-4 text-center">Quiz</th>
                                                                    <th className="py-3 pl-4 text-right">Delete</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-gray-50">
                                                                {books.map((book) => (
                                                                    <tr key={book.id || book.title} className="hover:bg-gray-50/50 group transition-colors">
                                                                        <td className="py-3 pr-4 font-medium text-gray-900">{book.title}</td>
                                                                        <td className="py-3 px-4 text-gray-500">{book.subject}</td>
                                                                        <td className="py-3 px-4 text-center">
                                                                            {book.questions && book.questions.length > 0 ? (
                                                                                <CheckCircle2 className="w-3.5 h-3.5 inline text-green-500" />
                                                                            ) : (
                                                                                <span className="text-gray-200">—</span>
                                                                            )}
                                                                        </td>
                                                                        <td className="py-3 pl-4 text-right">
                                                                            <button
                                                                                onClick={() => book.id && removeBook(book.id)}
                                                                                className="text-gray-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                                                                            >
                                                                                <Trash2 className="w-3.5 h-3.5" />
                                                                            </button>
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>
            </section>



        </div>
    );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode, label: string, value: string | number }) {
    return (
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex items-center gap-4">
            <div className="p-3 bg-gray-50 rounded-lg">
                {icon}
            </div>
            <div>
                <p className="text-sm text-gray-500">{label}</p>
                <p className="text-2xl font-bold text-gray-800">{value}</p>
            </div>
        </div>
    )
}
