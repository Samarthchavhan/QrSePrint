import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl: string =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.supabase.co";
const supabaseAnonKey: string =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "placeholder-anon-key";

export const isSupabaseConfigured: boolean = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

export const supabase: SupabaseClient = createClient(
  supabaseUrl,
  supabaseAnonKey
);

export const PRINT_FILES_BUCKET = "print-files";

export type PageLayoutOption = "1/1" | "1/2" | "1/4" | "1/6" | "1/8";

export type PrintOrderFile = {
  name: string;
  path: string;
  url: string;
  size: number;
  type: string;
  layout?: PageLayoutOption;
  pdfPassword?: string;
  colorMode?: "BW" | "COLOR";
  copies?: number;
};

export type PrintOrderStatus =
  | "pending"
  | "printing"
  | "completed"
  | "cancelled";

export type PrintOrder = {
  id: string;
  order_code: string;
  customer_name: string;
  files: PrintOrderFile[];
  status: PrintOrderStatus;
  created_at: string;
  shop_slug: string;
};

export interface ShopAccount {
  id: string;
  created_at: string;
  slug: string;
  shop_name: string;
  owner_name: string | null;
  passcode: string;
  monthly_fee: number;
  is_active: boolean;
  trial_days?: number;
  valid_until?: string | null;
}

export interface PrintAnalyticRow {
  id: string;
  created_at: string;
  shop_slug: string;
  bw_copies: number;
  color_copies: number;
}
