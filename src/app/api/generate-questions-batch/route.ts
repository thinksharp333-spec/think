
import { NextResponse } from 'next/server';

interface BookInput {
    id: number;
    title: string;
    grade: string;
    level: string;
    subject: string;
    pages: number;
    wordCount: number;
    text: string;
}

interface QuizQuestion {
    question: string;
    options: string[];
    correctAnswer: string;
}

function questionsForBook(wordCount: number, pages: number): number {
    if (wordCount >= 3000) return 10;
    if (wordCount >= 1500) return 8;
    if (wordCount >= 800) return 7;
    if (wordCount >= 300) return 5;
    if (pages >= 50) return 10;
    if (pages >= 20) return 7;
    return 5;
}

export async function POST(req: Request) {
    try {
        const apiKey = process.env.GROQ_API_KEY;

        if (!apiKey) {
            return NextResponse.json(
                { error: 'GROQ_API_KEY is not configured.' },
                { status: 500 }
            );
        }

        const body = await req.json();
        const books: BookInput[] = body.books;

        if (!Array.isArray(books) || books.length === 0) {
            return NextResponse.json({ results: [] });
        }

        if (books.length > 10) {
            return NextResponse.json(
                { error: 'Maximum 10 books allowed per request.' },
                { status: 400 }
            );
        }

        const booksPayload = books.map(book => {
            const hasText =
                typeof book.text === 'string' &&
                book.text.trim().length > 60;

            return {
                id: book.id,
                title: book.title,
                grade: book.grade,
                level: book.level,
                subject: book.subject,
                count: questionsForBook(
                    Number(book.wordCount || 0),
                    Number(book.pages || 0)
                ),
                text: hasText
                    ? book.text.slice(0, 800)
                    : `Book title: "${book.title}". Subject: ${book.subject}. Grade: ${book.grade}. Reading level: ${book.level}. Educational book for children.`,
            };
        });

        const systemPrompt = `
You are an expert educational quiz author for children
in Indian schools, ages 5 to 12.

Create reading comprehension questions based on the
provided book information.

Rules:
- Generate exactly the requested number of questions.
- Questions must be based on the supplied book text.
- Use simple, age-appropriate language.
- Match the student's grade and reading level.
- Never include violent or adult content.
- Do not ask meta-questions about the title or page count.
- Every question must have exactly four different options.
- correctAnswer must exactly match one option.
- Include one results entry for every book.
`;

        const userPrompt = `
Generate quizzes for these books:

${JSON.stringify(booksPayload)}

For each book, use its specified count.
Preserve the original book IDs.
`;

        const response = await fetch(
            'https://api.groq.com/openai/v1/chat/completions',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${apiKey}`,
                },
                body: JSON.stringify({
                    model: 'openai/gpt-oss-20b',
                    messages: [
                        {
                            role: 'system',
                            content: systemPrompt,
                        },
                        {
                            role: 'user',
                            content: userPrompt,
                        },
                    ],
                    temperature: 0.2,
                    max_completion_tokens: 8192,

                    // Structured JSON output
                    response_format: {
                        type: 'json_schema',
                        json_schema: {
                            name: 'book_quiz_results',
                            strict: true,
                            schema: {
                                type: 'object',
                                properties: {
                                    results: {
                                        type: 'array',
                                        items: {
                                            type: 'object',
                                            properties: {
                                                id: {
                                                    type: 'integer',
                                                },
                                                questions: {
                                                    type: 'array',
                                                    items: {
                                                        type: 'object',
                                                        properties: {
                                                            question: {
                                                                type: 'string',
                                                            },
                                                            options: {
                                                                type: 'array',
                                                                items: {
                                                                    type: 'string',
                                                                },
                                                            },
                                                            correctAnswer: {
                                                                type: 'string',
                                                            },
                                                        },
                                                        required: [
                                                            'question',
                                                            'options',
                                                            'correctAnswer',
                                                        ],
                                                        additionalProperties: false,
                                                    },
                                                },
                                            },
                                            required: [
                                                'id',
                                                'questions',
                                            ],
                                            additionalProperties: false,
                                        },
                                    },
                                },
                                required: ['results'],
                                additionalProperties: false,
                            },
                        },
                    },
                }),
            }
        );

        if (!response.ok) {
            const errorText = await response.text();

            console.error('[Groq API Error]', {
                status: response.status,
                details: errorText,
            });

            return NextResponse.json(
                {
                    error: 'GROQ_API_ERROR',
                    status: response.status,
                    message: errorText,
                },
                { status: response.status }
            );
        }

        const jsonResponse = await response.json();

        const raw =
            jsonResponse.choices?.[0]?.message?.content || '';

        if (!raw) {
            console.error(
                '[Groq API] Empty response:',
                JSON.stringify(jsonResponse).slice(0, 1000)
            );

            return NextResponse.json(
                {
                    error: 'Groq returned an empty response.',
                    results: [],
                },
                { status: 502 }
            );
        }

        let parsed: any;

        try {
            parsed = JSON.parse(raw);
        } catch (error) {
            console.error(
                '[Groq API] JSON parsing failed:',
                raw.slice(0, 1000),
                error
            );

            return NextResponse.json(
                {
                    error: 'Could not parse Groq quiz response.',
                    results: [],
                },
                { status: 502 }
            );
        }

        const parsedResults = Array.isArray(parsed)
            ? parsed
            : parsed.results;

        if (!Array.isArray(parsedResults)) {
            return NextResponse.json(
                {
                    error: 'Invalid quiz response structure.',
                    results: [],
                },
                { status: 502 }
            );
        }

        const validBookIds = new Set(books.map(book => book.id));

        const results = parsedResults
            .filter((entry: any) =>
                validBookIds.has(entry.id)
            )
            .map((entry: any) => {
                const expectedBook = books.find(
                    book => book.id === entry.id
                );

                const expectedCount = questionsForBook(
                    Number(expectedBook?.wordCount || 0),
                    Number(expectedBook?.pages || 0)
                );

                const questions: QuizQuestion[] = (
                    Array.isArray(entry.questions)
                        ? entry.questions
                        : []
                )
                    .filter((q: any) =>
                        q &&
                        typeof q.question === 'string' &&
                        q.question.trim().length > 0 &&
                        Array.isArray(q.options) &&
                        q.options.length === 4 &&
                        q.options.every(
                            (option: any) =>
                                typeof option === 'string' &&
                                option.trim().length > 0
                        ) &&
                        new Set(q.options).size === 4 &&
                        typeof q.correctAnswer === 'string' &&
                        q.options.includes(q.correctAnswer)
                    )
                    .slice(0, expectedCount);

                return {
                    id: entry.id,
                    questions,
                };
            });

        return NextResponse.json({ results });

    } catch (error: any) {
        console.error('[Groq API] Unexpected error:', error);

        return NextResponse.json(
            {
                error: 'QUIZ_GENERATION_FAILED',
                message: error?.message || 'Unexpected server error.',
            },
            { status: 500 }
        );
    }
}
