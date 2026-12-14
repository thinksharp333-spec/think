

import { NextRequest, NextResponse } from 'next/server';

function extractGoogleDriveFileId(input: string): string | null {
    const value = input.trim();

    // Plain Google Drive file ID
    if (/^[a-zA-Z0-9_-]{20,}$/.test(value)) {
        return value;
    }

    try {
        const url = new URL(value);

        if (
            url.hostname !== 'drive.google.com' &&
            url.hostname !== 'docs.google.com'
        ) {
            return null;
        }

        // https://drive.google.com/file/d/FILE_ID/view
        const pathMatch = url.pathname.match(/\/file\/d\/([^/]+)/);
        if (pathMatch?.[1]) return pathMatch[1];

        // https://drive.google.com/open?id=FILE_ID
        // https://drive.google.com/uc?id=FILE_ID
        return url.searchParams.get('id');
    } catch {
        return null;
    }
}

function isPdf(data: ArrayBuffer): boolean {
    const bytes = new Uint8Array(data);
    const header = new TextDecoder().decode(bytes.slice(0, 1024));

    return header.includes('%PDF-');
}

async function fetchGoogleDrivePdf(fileId: string): Promise<ArrayBuffer> {
    const apiKey =
        process.env.GOOGLE_DRIVE_API_KEY ||
        process.env.NEXT_PUBLIC_GOOGLE_DRIVE_API_KEY;

    // First try Google Drive API
    if (apiKey) {
        const apiUrl =
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}` +
            `?alt=media&key=${encodeURIComponent(apiKey)}`;

        try {
            const response = await fetch(apiUrl, {
                cache: 'no-store',
                redirect: 'follow',
            });

            if (response.ok) {
                const data = await response.arrayBuffer();

                if (isPdf(data)) return data;
            }

            console.warn(
                '[ProxyPDF] Google Drive API did not return a valid PDF:',
                response.status
            );
        } catch (error) {
            console.warn('[ProxyPDF] Google Drive API fetch failed:', error);
        }
    }

    // Fallback for publicly shared Google Drive files
    const downloadUrl =
        `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}` +
        '&export=download&confirm=t';

    const response = await fetch(downloadUrl, {
        cache: 'no-store',
        redirect: 'follow',
        headers: {
            'User-Agent': 'Mozilla/5.0',
        },
    });

    if (!response.ok) {
        throw new Error(`Google Drive download failed: HTTP ${response.status}`);
    }

    const data = await response.arrayBuffer();

    if (!isPdf(data)) {
        throw new Error(
            'Google Drive did not return a valid PDF. Check file permissions, file type, and download access.'
        );
    }

    return data;
}

export async function GET(request: NextRequest) {
    const { searchParams } = new URL(request.url);
    const input = searchParams.get('fileId');

    if (!input) {
        return NextResponse.json(
            { error: 'fileId or Google Drive URL is required' },
            { status: 400 }
        );
    }

    try {
        let pdfData: ArrayBuffer;

        const driveFileId = extractGoogleDriveFileId(input);

        if (driveFileId) {
            // Google Drive link or file ID
            pdfData = await fetchGoogleDrivePdf(driveFileId);
        } else if (
            input.startsWith('https://') ||
            input.startsWith('http://')
        ) {
            // External URL or Supabase Storage URL
            const headers: Record<string, string> = {};

            if (input.includes('.supabase.co/storage/')) {
                const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

                if (anonKey) {
                    headers.apikey = anonKey;
                    headers.Authorization = `Bearer ${anonKey}`;
                }
            }

            const response = await fetch(input, {
                headers,
                cache: 'no-store',
                redirect: 'follow',
            });

            if (!response.ok) {
                throw new Error(`PDF source returned HTTP ${response.status}`);
            }

            pdfData = await response.arrayBuffer();

            if (!isPdf(pdfData)) {
                throw new Error(
                    'The supplied URL did not return a valid PDF file.'
                );
            }
        } else {
            return NextResponse.json(
                { error: 'Invalid Google Drive file ID or PDF URL' },
                { status: 400 }
            );
        }

        return new NextResponse(pdfData, {
            status: 200,
            headers: {
                'Content-Type': 'application/pdf',
                'Content-Length': String(pdfData.byteLength),
                'Content-Disposition': 'inline',
                'Cache-Control': 'public, max-age=3600',
                'X-Content-Type-Options': 'nosniff',
            },
        });
    } catch (error: any) {
        console.error('[ProxyPDF] Error:', error);

        return NextResponse.json(
            {
                error: error.message || 'Unable to fetch PDF',
            },
            { status: 502 }
        );
    }
}
