import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE || '').trim();
const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

function extractSupabaseProjectRef(urlStr: string): string | null {
    try {
        const host = new URL(urlStr).hostname;
        return host.endsWith('.supabase.co') ? host.split('.')[0] || null : null;
    } catch {
        return null;
    }
}

function extractPgPoolerProjectRef(pgUri: string | undefined): string | null {
    if (!pgUri) return null;
    try {
        const user = decodeURIComponent(new URL(pgUri.trim()).username);
        return user.startsWith('postgres.') ? user.slice('postgres.'.length) || null : null;
    } catch {
        return null;
    }
}

if (!supabaseUrl || (!supabaseServiceRoleKey && !supabaseAnonKey)) {
    console.error('CRITICAL: Supabase environment variables are missing!');
}

const urlRef = extractSupabaseProjectRef(supabaseUrl);
const pgRef = extractPgPoolerProjectRef(process.env.PG_CONNECTION_STRING);
if (urlRef && pgRef && urlRef !== pgRef) {
    console.warn(
        `[Supabase] Project ref mismatch: SUPABASE_URL uses "${urlRef}" while PG_CONNECTION_STRING uses "${pgRef}".`
    );
}

// Service Role client for backend administrative tasks (bypasses RLS)
export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
        autoRefreshToken: false,
        persistSession: false
    }
});

// Anon client for public/client-impersonation tasks if needed
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

console.log('Supabase initialized successfully');
