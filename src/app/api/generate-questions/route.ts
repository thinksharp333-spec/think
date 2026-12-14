
import { NextResponse } from 'next/server';

interface QuizQuestion {
    question: string;
    options: string[];
    correctAnswer: string;
}

function getQuestionCount(wordCount: number, pages: number): number {
    if (wordCount > 0) {
        if (wordCount >= 3000) return 10;
        if (wordCount >= 1500) return 8;
        if (wordCount >= 800) return 7;
        if (wordCount >= 300) return 5;
        return 3;
    }

    if (pages >= 50) return 10;
    if (pages >= 20) return 7;
    return 5;
}

function parseAndValidateQuestions(raw: string): QuizQuestion[] {
    try {
        let clean = raw.trim();

        const start = clean.indexOf('[');
        const end = clean.lastIndexOf(']');

        if (start !== -1 && end !== -1 && end > start) {
            clean = clean.substring(start, end + 1);
        }

        const parsed = JSON.parse(clean);

        return (Array.isArray(parsed) ? parsed : []).filter((q: any) =>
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
        );
    } catch {
        return [];
    }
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

        const {
            text,
            pages,
            title,
            grade,
            level,
            subject,
            wordCount,
        } = await req.json();

        const count = getQuestionCount(
            Number(wordCount || 0),
            Number(pages || 10)
        );

        let promptText = (text || '').trim();

        if (promptText.length < 80) {
            promptText = `Book title: "${title}". Subject: ${subject}. Grade: ${grade}. Level: ${level}. (Full text could not be extracted.)`;
        }

        if (promptText.length > 12000) {
            const third = Math.floor(12000 / 3);
            const mid = Math.floor(promptText.length / 2);

            promptText =
                promptText.slice(0, third) +
                ' ... ' +
                promptText.slice(
                    mid - Math.floor(third / 2),
                    mid + Math.floor(third / 2)
                ) +
                ' ... ' +
                promptText.slice(-third);
        }

        const isFallback = promptText.includes(
            '(Full text could not be extracted.)'
        );

        const systemPrompt = `You are an expert educational quiz author creating reading comprehension questions for children in Indian schools (ages 5-12).

RULES:
- Generate exactly ${count} questions.
- Each question must have exactly four distinct answer options.
- Every question must have these three fields: question, options, correctAnswer.
- correctAnswer must exactly match one element of options.
- Questions must be clear and age-appropriate.
${isFallback
    ? '- Since the full text could not be provided, create plausible, generic reading comprehension questions based ONLY on the book title.'
    : '- Questions must be grounded in the actual text provided, not generic.'}
- Options must be plausible and varied.
- Use simple language suitable for Grade ${grade}, Level ${level}.
- If the provided text is in a local language (e.g. Marathi, Hindi), questions and options MUST be generated in that exact same language.
- Do NOT generate meta-questions like "What is the title?" or "How many pages?".
- Never include violent, scary, or adult content.
- Return only the requested JSON structure.`;

        const userPrompt = `Generate exactly ${count} reading comprehension questions based on the following text excerpt from "${title}" (${subject}, ${grade}, Level ${level}).

Text:
${promptText}`;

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
                    max_completion_tokens: 4096,

                    response_format: {
                        type: 'json_schema',
                        json_schema: {
                            name: 'single_book_quiz',
                            strict: true,
                            schema: {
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
                    },
                }),
            }
        );

        if (!response.ok) {
            const errorText = await response.text();

            console.error('[Groq Single Quiz API Error]', {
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
                '[Groq Single Quiz API] Empty response:',
                JSON.stringify(jsonResponse).slice(0, 1000)
            );

            return NextResponse.json(
                {
                    error: 'Groq returned an empty response.',
                    questions: [],
                },
                { status: 502 }
            );
        }

        const questions = parseAndValidateQuestions(raw).slice(0, count);

        if (questions.length === 0) {
            console.error(
                '[Groq Single Quiz API] No valid questions:',
                raw.slice(0, 1000)
            );

            return NextResponse.json(
                {
                    error: 'Groq did not return valid quiz questions.',
                    questions: [],
                },
                { status: 502 }
            );
        }

        return NextResponse.json({
            questions,
            wordCount: wordCount || 0,
            provider: 'groq',
        });

    } catch (error: any) {
        console.error('Generate questions error:', error);

        return NextResponse.json(
            {
                error: error?.message || 'Internal Server Error',
            },
            { status: 500 }
        );
    }
}
