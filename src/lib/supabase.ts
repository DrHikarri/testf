import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://cpfhpsjrfvxwtbenylkp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_nYUlnaZarzQ0E0haFl92Tg_J3lJo_Fc';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

