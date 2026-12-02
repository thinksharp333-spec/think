// import { NextRequest, NextResponse } from 'next/server';
// import { createClient } from '@supabase/supabase-js';
// import bcrypt from 'bcryptjs';
// import { verifyTurnstileToken } from '@/lib/turnstile';

// export async function POST(req: NextRequest) {
//     const body = await req.json();

//     const isHuman = await verifyTurnstileToken(body.turnstileToken);
//     if (!isHuman) {
//         return NextResponse.json({ error: 'Security check failed. Please try again.' }, { status: 400 });
//     }

//     const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
//     const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

//     if (!supabaseUrl || !serviceRoleKey) {
//         return NextResponse.json({ error: 'Server configuration error.' }, { status: 500 });
//     }

//     const adminClient = createClient(supabaseUrl, serviceRoleKey);

//     // 1. Find user by mobile
//     const { data: user, error: findError } = await adminClient
//         .from('users')
//         .select('id, favourite_food')
//         .eq('mobile', body.mobile)
//         .single();

//     if (findError || !user) {
//         return NextResponse.json({ error: 'User not found.' }, { status: 404 });
//     }

//     // 2. Validate favourite food (case-insensitive)
//     const userFood = (user.favourite_food || '').trim().toLowerCase();
//     const inputFood = (body.favouriteFood || '').trim().toLowerCase();

//     if (!userFood) {
//         return NextResponse.json({ error: 'No favourite food is configured for this account. Please contact admin.' }, { status: 403 });
//     }

//     if (userFood !== inputFood) {
//         return NextResponse.json({ error: 'Incorrect favourite food.' }, { status: 403 });
//     }

//     // 3. Hash the new password before storing
//     const passwordHash = await bcrypt.hash(body.newPassword, 12);

//     const { error: updateError } = await adminClient
//         .from('users')
//         .update({ password: passwordHash })
//         .eq('id', user.id);

//     if (updateError) {
//         return NextResponse.json({ error: 'Failed to update password.' }, { status: 500 });
//     }

//     return NextResponse.json({ success: true });
// }


import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';
import { verifyTurnstileToken } from '@/lib/turnstile';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();

        const mobile =
            typeof body.mobile === 'string' ? body.mobile.trim() : '';

        const newPassword =
            typeof body.newPassword === 'string' ? body.newPassword : '';

        const turnstileToken =
            typeof body.turnstileToken === 'string'
                ? body.turnstileToken
                : '';

        // Validate required fields
        if (!mobile || !newPassword || !turnstileToken) {
            return NextResponse.json(
                { error: 'Please provide all required information.' },
                { status: 400 }
            );
        }

        // Validate Indian mobile number
        if (!/^[6-9]\d{9}$/.test(mobile)) {
            return NextResponse.json(
                { error: 'Please enter a valid mobile number.' },
                { status: 400 }
            );
        }

        // Validate password
        if (newPassword.length < 6) {
            return NextResponse.json(
                { error: 'Password must contain at least 6 characters.' },
                { status: 400 }
            );
        }

        // Verify Cloudflare Turnstile
        const isHuman = await verifyTurnstileToken(turnstileToken);

        if (!isHuman) {
            return NextResponse.json(
                { error: 'Security check failed. Please try again.' },
                { status: 400 }
            );
        }

        // Check server configuration
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!supabaseUrl || !serviceRoleKey) {
            return NextResponse.json(
                { error: 'Server configuration error.' },
                { status: 500 }
            );
        }

        const adminClient = createClient(
            supabaseUrl,
            serviceRoleKey
        );

        // Find an active student using their registered mobile number
        // Favourite Food verification has been removed.
        const { data: user, error: findError } = await adminClient
            .from('users')
            .select('id')
            .eq('mobile', mobile)
            .eq('role', 'student')
            .eq('is_active', true)
            .maybeSingle();

        if (findError) {
            console.error('Find student error:', findError);

            return NextResponse.json(
                { error: 'Unable to verify student account.' },
                { status: 500 }
            );
        }

        if (!user) {
            return NextResponse.json(
                { error: 'Student account not found. Please check your mobile number.' },
                { status: 404 }
            );
        }

        // Hash the new password
        const passwordHash = await bcrypt.hash(newPassword, 12);

        // Update student password
        const { error: updateError } = await adminClient
            .from('users')
            .update({ password: passwordHash })
            .eq('id', user.id)
            .eq('role', 'student')
            .eq('is_active', true);

        if (updateError) {
            console.error('Update password error:', updateError);

            return NextResponse.json(
                { error: 'Failed to update password. Please try again.' },
                { status: 500 }
            );
        }

        return NextResponse.json({
            success: true,
            message: 'Password updated successfully.'
        });

    } catch (error) {
        console.error('Reset password API error:', error);

        return NextResponse.json(
            { error: 'Something went wrong. Please try again.' },
            { status: 500 }
        );
    }
}
