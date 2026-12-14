
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 200;

export async function GET(request: Request) {
    try {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!supabaseUrl || !serviceRoleKey) {
            return NextResponse.json(
                { error: 'Server configuration error.' },
                { status: 500 }
            );
        }

        const { searchParams } = new URL(request.url);

        const requestedPage = Number.parseInt(
            searchParams.get('page') || '1',
            10
        );

        const requestedPageSize = Number.parseInt(
            searchParams.get('pageSize') || String(DEFAULT_PAGE_SIZE),
            10
        );

        const page = Number.isFinite(requestedPage)
            ? Math.max(1, requestedPage)
            : 1;

        const pageSize = Number.isFinite(requestedPageSize)
            ? Math.min(MAX_PAGE_SIZE, Math.max(1, requestedPageSize))
            : DEFAULT_PAGE_SIZE;

        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;

        const adminClient = createClient(
            supabaseUrl,
            serviceRoleKey,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                },
            }
        );

      const { data, error, count } = await adminClient
    .from('books')
    .select(
        'id, title, "fileId", grade, pages, "pdfUrl", level, subject, language, "coverUrl", avg_rating, review_count',
        { count: 'exact' }
    )
    .order('id', { ascending: true })
    .range(from, to);

        if (error) {
            console.error('[Books API] Fetch failed:', error.message);

            return NextResponse.json(
                { error: error.message },
                { status: 500 }
            );
        }

        const books = data || [];
        const total = count ?? books.length;

        return NextResponse.json(
            {
                books,
                page,
                pageSize,
                total,
                hasMore: from + books.length < total,
            },
            {
                headers: {
                    'Cache-Control': 'no-store',
                },
            }
        );
    } catch (error) {
        console.error('[Books API] Unexpected error:', error);

        return NextResponse.json(
            { error: 'Failed to fetch books.' },
            { status: 500 }
        );
    }
}
