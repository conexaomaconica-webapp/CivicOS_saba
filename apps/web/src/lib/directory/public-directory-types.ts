import { createClient } from '@supabase/supabase-js';
import type { AppDatabase } from '@/types/database-extensions';

/**
 * Tipagens públicas compartilhadas para consultas e RPCs do Guia Empresarial.
 * Evita uso de `any` nos endpoints e páginas públicas (Web e Mobile BFF).
 */

export interface PublicBusinessMasonicConnection {
  type: string;
  lodge_name: string | null;
}

export interface PublicBusinessesSearchItem {
  id: string;
  slug: string;
  name: string;
  short_description?: string | null;
  description?: string | null;
  logo_url?: string | null;
  cover_url?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  city?: string | null;
  state?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distance_km?: number | null;
  is_verified?: boolean;
  effective_plan_code?: string | null;
  plan_code?: string | null;
  plan_tier?: string | null;
  recognitions?: string[];
  is_founder?: boolean;
  is_pedra_fundamental?: boolean;
  is_featured?: boolean;
  views_count?: number | null;
  rating_average?: number | null;
  reviews_count?: number;
  has_benefits?: boolean;
  has_events?: boolean;
  cover_offset_y?: number | null;
  cover_zoom?: number | null;
  cover_fit_mode?: 'cover' | 'contain' | null;
  cover_background_color?: string | null;
  logo_background_color?: string | null;
  masonic_connection?: PublicBusinessMasonicConnection | null;
  matched_by_sql?: boolean;
  sql_rank?: number | null;
  relevance_score?: number | null;
}

export interface PublicBusinessesSearchResponse {
  items: PublicBusinessesSearchItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  has_next_page?: boolean;
  has_previous_page?: boolean;
  rotation_cycle_id?: string | null;
}

export interface PublicDirectoryCategoryItem {
  id: string;
  name: string;
  slug: string;
  icon_name: string | null;
  business_count?: number;
}

export interface PublicDirectoryBannerItem {
  id: string;
  title?: string | null;
  subtitle?: string | null;
  cta_text?: string | null;
  cta_url?: string | null;
  action_type?: string | null;
  target_image_url?: string | null;
  target_pdf_url?: string | null;
  image_mobile_url?: string | null;
  image_desktop_url?: string | null;
}

export interface PublicDirectoryHomeSettings {
  hero_title?: string | null;
  hero_subtitle?: string | null;
  hero_search_placeholder?: string | null;
  default_page_size?: number | null;
  sections_config?: Array<{
    id: string;
    enabled?: boolean;
    order?: number;
    display_mode?: string;
    speed?: number;
    logo_style?: string;
  }> | null;
  sponsored_display_mode?: 'cards' | 'logos' | null;
  sponsored_marquee_speed?: number | null;
  sponsored_logo_style?: 'standard' | 'clean' | null;
}

export interface PublicDirectoryHomeData {
  settings?: PublicDirectoryHomeSettings | null;
  banners?: PublicDirectoryBannerItem[];
  categories?: PublicDirectoryCategoryItem[];
  home_categories?: PublicDirectoryCategoryItem[];
  sponsored?: PublicBusinessesSearchItem[];
  available_cities?: string[];
}

export interface PublicResponsibleInfo {
  name?: string;
  community_label?: string;
  organization?: string;
}

export interface PublicBusinessAttributeRow {
  business_id?: string;
  attribute_key: string;
  attribute_value: string | null;
}

export interface PublicBusinessLocationRow {
  city: string | null;
  state: string | null;
  is_headquarters?: boolean | null;
  created_at?: string | null;
}

export interface PublicBusinessActiveLocationItem {
  id: string;
  city?: string | null;
  business_locations?: PublicBusinessLocationRow[] | PublicBusinessLocationRow | null;
}

export interface PublicBusinessDetailRecord {
  id?: string;
  business_id?: string;
  name?: string;
  slug?: string;
  description?: string | null;
  logo_url?: string | null;
  cover_url?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  city?: string | null;
  state?: string | null;
  effective_plan_code?: string | null;
  plan_code?: string | null;
  plan_tier?: string | null;
  views_count?: number;
  cover_offset_y?: number | null;
  cover_zoom?: number | null;
  cover_fit_mode?: string | null;
  cover_background_color?: string | null;
  logo_background_color?: string | null;
  benefits?: Array<{
    id?: string;
    discount_percentage?: number | null;
    external_url?: string | null;
    [key: string]: unknown;
  }>;
  services?: Array<{
    id?: string;
    image_url?: string | null;
    action_url?: string | null;
    [key: string]: unknown;
  }>;
  events?: unknown[];
  posts?: unknown[];
  certifications?: Array<{ id: string; url: string; zoom_percent: number }>;
  recognitions?: unknown[];
  media?: Array<{ url?: string | null; media_type?: string | null; display_order?: number | null; [key: string]: unknown }>;
  [key: string]: unknown;
}

export type InstitutionalRecognitionRow = {
  key: string;
  title: string;
  description: string | null;
  seal_url: string | null;
  compact_seal_url: string | null;
  header_display: string | null;
  header_scale: number | null;
  card_display: string | null;
  is_active: boolean;
  priority_order: number | null;
};

export type PublicDirectoryFunctions = {
  _resolve_public_tenant_id: {
    Args: { p_host: string };
    Returns: string | null;
  };
  public_directory_home_data: {
    Args: { p_host: string; p_city?: string | null };
    Returns: PublicDirectoryHomeData;
  };
  public_directory_categories: {
    Args: { p_host: string };
    Returns: PublicDirectoryCategoryItem[];
  };
  public_business_detail: {
    Args: { p_host: string; p_business_slug: string };
    Returns: PublicBusinessDetailRecord[];
  };
  public_business_responsibles: {
    Args: { p_host: string; p_slugs: string[] };
    Returns: Record<string, PublicResponsibleInfo>;
  };
  public_businesses_search: {
    Args: {
      p_host: string;
      p_query?: string | null;
      p_slugs?: string[] | null;
      p_state?: string | null;
      p_city?: string | null;
      p_category_slug?: string | null;
      p_subcategory_slug?: string | null;
      p_relationships?: string[] | null;
      p_recognitions?: string[] | null;
      p_plans?: string[] | null;
      p_verified?: boolean | null;
      p_has_benefits?: boolean | null;
      p_user_lat?: number | null;
      p_user_lng?: number | null;
      p_max_distance_km?: number | null;
      p_sort?: string;
      p_page?: number;
      p_page_size?: number;
      p_rotation_cycle_id?: string | null;
      p_origin?: string | null;
      p_platform?: string | null;
    };
    Returns: PublicBusinessesSearchResponse;
  };
};

export type PublicDirectoryExtraTables = {
  businesses: {
    Row: AppDatabase['public']['Tables']['businesses']['Row'] & {
      city?: string | null;
      state?: string | null;
      is_pedra_fundamental?: boolean | null;
      views_count?: number | null;
      search_keywords?: string | null;
    };
    Insert: AppDatabase['public']['Tables']['businesses']['Insert'] & Record<string, unknown>;
    Update: AppDatabase['public']['Tables']['businesses']['Update'] & Record<string, unknown>;
    Relationships: AppDatabase['public']['Tables']['businesses']['Relationships'];
  };
  directory_home_settings: {
    Row: {
      id: string;
      tenant_id: string;
      hero_title: string;
      hero_subtitle: string | null;
      hero_search_placeholder: string | null;
      default_page_size: number;
      sections_config: Array<{
        id: string;
        enabled?: boolean;
        order?: number;
        display_mode?: string;
        speed?: number;
        logo_style?: string;
      }>;
      sponsored_display_mode: 'cards' | 'logos' | null;
      sponsored_marquee_speed: number | null;
      sponsored_logo_style: 'standard' | 'clean' | null;
      created_at: string;
      updated_at: string;
    };
    Insert: Record<string, unknown>;
    Update: Record<string, unknown>;
    Relationships: [
      {
        foreignKeyName: 'directory_home_settings_tenant_id_fkey';
        columns: ['tenant_id'];
        isOneToOne: true;
        referencedRelation: 'tenants';
        referencedColumns: ['id'];
      },
    ];
  };
  directory_banners: {
    Row: {
      id: string;
      tenant_id: string;
      title: string;
      subtitle: string | null;
      cta_text: string | null;
      cta_url: string | null;
      action_type: string | null;
      target_image_url: string | null;
      target_pdf_url: string | null;
      image_desktop_url: string;
      image_mobile_url: string | null;
      city: string | null;
      display_order: number;
      is_active: boolean;
      start_at: string | null;
      end_at: string | null;
      created_at: string;
      updated_at: string;
    };
    Insert: Record<string, unknown>;
    Update: Record<string, unknown>;
    Relationships: [
      {
        foreignKeyName: 'directory_banners_tenant_id_fkey';
        columns: ['tenant_id'];
        isOneToOne: false;
        referencedRelation: 'tenants';
        referencedColumns: ['id'];
      },
    ];
  };
  directory_featured_categories: {
    Row: {
      id: string;
      tenant_id: string;
      category_id: string;
      custom_title: string | null;
      icon_name: string | null;
      display_order: number;
      is_active: boolean;
      created_at: string;
      updated_at: string;
    };
    Insert: Record<string, unknown>;
    Update: Record<string, unknown>;
    Relationships: [
      {
        foreignKeyName: 'directory_featured_categories_category_id_fkey';
        columns: ['category_id'];
        isOneToOne: false;
        referencedRelation: 'categories';
        referencedColumns: ['id'];
      },
      {
        foreignKeyName: 'directory_featured_categories_tenant_id_fkey';
        columns: ['tenant_id'];
        isOneToOne: false;
        referencedRelation: 'tenants';
        referencedColumns: ['id'];
      },
    ];
  };
  business_recognitions: {
    Row: {
      id: string;
      tenant_id: string;
      business_id: string;
      recognition_key: string;
      is_active: boolean;
      granted_at: string;
      granted_by: string | null;
      revoked_at: string | null;
      justification: string | null;
      created_at: string;
      updated_at: string;
    };
    Insert: Record<string, unknown>;
    Update: Record<string, unknown>;
    Relationships: [
      {
        foreignKeyName: 'fk_business_recognitions_business_tenant';
        columns: ['business_id', 'tenant_id'];
        isOneToOne: false;
        referencedRelation: 'businesses';
        referencedColumns: ['id', 'tenant_id'];
      },
      {
        foreignKeyName: 'business_recognitions_recognition_key_fkey';
        columns: ['recognition_key'];
        isOneToOne: false;
        referencedRelation: 'institutional_recognitions';
        referencedColumns: ['key'];
      },
    ];
  };
  institutional_recognitions: {
    Row: InstitutionalRecognitionRow & {
      id: string;
      tooltip: string | null;
      created_at: string;
      updated_at: string;
    };
    Insert: Record<string, unknown>;
    Update: Record<string, unknown>;
    Relationships: [];
  };
  business_certifications: {
    Row: {
      id: string;
      tenant_id: string;
      business_id: string;
      image_url: string;
      storage_path: string | null;
      display_order: number;
      zoom_percent: number;
      content_hash: string | null;
      created_at: string;
      updated_at: string;
    };
    Insert: Record<string, unknown>;
    Update: Record<string, unknown>;
    Relationships: [
      {
        foreignKeyName: 'fk_bus_certifications_business';
        columns: ['tenant_id', 'business_id'];
        isOneToOne: false;
        referencedRelation: 'businesses';
        referencedColumns: ['tenant_id', 'id'];
      },
    ];
  };
};

export type PublicDirectoryDatabase = Omit<AppDatabase, 'public'> & {
  public: Omit<AppDatabase['public'], 'Tables' | 'Functions'> & {
    Tables: Omit<AppDatabase['public']['Tables'], keyof PublicDirectoryExtraTables> & PublicDirectoryExtraTables;
    Functions: Omit<AppDatabase['public']['Functions'], keyof PublicDirectoryFunctions> & PublicDirectoryFunctions;
  };
};

export function createPublicDirectoryClient(useServiceRole = false) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const key = useServiceRole && serviceKey ? serviceKey : anonKey;
  return createClient<PublicDirectoryDatabase>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
