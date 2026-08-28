export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      admins: {
        Row: {
          company_id: string | null
          created_at: string | null
          email: string
          full_name: string | null
          id: string
          is_active: boolean | null
          otp_bypass: boolean
        }
        Insert: {
          company_id?: string | null
          created_at?: string | null
          email: string
          full_name?: string | null
          id: string
          is_active?: boolean | null
          otp_bypass?: boolean
        }
        Update: {
          company_id?: string | null
          created_at?: string | null
          email?: string
          full_name?: string | null
          id?: string
          is_active?: boolean | null
          otp_bypass?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "admins_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      callback_leads: {
        Row: {
          company_id: string | null
          created_at: string | null
          id: string
          job_title: string | null
          name: string
          phone: string
          preferred_date: Json | null
          preferred_time_slot: Database["public"]["Enums"]["time_slot"] | null
        }
        Insert: {
          company_id?: string | null
          created_at?: string | null
          id?: string
          job_title?: string | null
          name: string
          phone: string
          preferred_date?: Json | null
          preferred_time_slot?: Database["public"]["Enums"]["time_slot"] | null
        }
        Update: {
          company_id?: string | null
          created_at?: string | null
          id?: string
          job_title?: string | null
          name?: string
          phone?: string
          preferred_date?: Json | null
          preferred_time_slot?: Database["public"]["Enums"]["time_slot"] | null
        }
        Relationships: [
          {
            foreignKeyName: "callback_leads_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          area: string | null
          created_at: string
          id: string
          keywords: string[] | null
          legal_name: string | null
          locality: string | null
          logo_url: string | null
          logo_white_url: string | null
          name: string
          postal_code: string | null
          region: string | null
          region_code: string | null
          slug: string
          sublogo_url: string | null
          tagline: string | null
          updated_at: string
        }
        Insert: {
          area?: string | null
          created_at?: string
          id?: string
          keywords?: string[] | null
          legal_name?: string | null
          locality?: string | null
          logo_url?: string | null
          logo_white_url?: string | null
          name: string
          postal_code?: string | null
          region?: string | null
          region_code?: string | null
          slug: string
          sublogo_url?: string | null
          tagline?: string | null
          updated_at?: string
        }
        Update: {
          area?: string | null
          created_at?: string
          id?: string
          keywords?: string[] | null
          legal_name?: string | null
          locality?: string | null
          logo_url?: string | null
          logo_white_url?: string | null
          name?: string
          postal_code?: string | null
          region?: string | null
          region_code?: string | null
          slug?: string
          sublogo_url?: string | null
          tagline?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      company_settings: {
        Row: {
          company_logo_url: string | null
          company_logo_white_url: string | null
          id: number
          updated_at: string | null
          xsquared_logo_url: string | null
        }
        Insert: {
          company_logo_url?: string | null
          company_logo_white_url?: string | null
          id?: number
          updated_at?: string | null
          xsquared_logo_url?: string | null
        }
        Update: {
          company_logo_url?: string | null
          company_logo_white_url?: string | null
          id?: number
          updated_at?: string | null
          xsquared_logo_url?: string | null
        }
        Relationships: []
      }
      company_subscriptions: {
        Row: {
          billing_email: string | null
          company_id: string
          current_period_end: string | null
          deletion_due_at: string | null
          extra_projects: number
          gstin: string | null
          included_projects: number
          notes: string | null
          plan: string
          razorpay_customer_id: string | null
          razorpay_subscription_id: string | null
          status: string
          suspended_at: string | null
          trial_ends_at: string | null
          updated_at: string
        }
        Insert: {
          billing_email?: string | null
          company_id: string
          current_period_end?: string | null
          deletion_due_at?: string | null
          extra_projects?: number
          gstin?: string | null
          included_projects?: number
          notes?: string | null
          plan?: string
          razorpay_customer_id?: string | null
          razorpay_subscription_id?: string | null
          status?: string
          suspended_at?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          billing_email?: string | null
          company_id?: string
          current_period_end?: string | null
          deletion_due_at?: string | null
          extra_projects?: number
          gstin?: string | null
          included_projects?: number
          notes?: string | null
          plan?: string
          razorpay_customer_id?: string | null
          razorpay_subscription_id?: string | null
          status?: string
          suspended_at?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_subscriptions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      saas_leads: {
        Row: {
          city: string | null
          company_name: string | null
          created_at: string
          id: string
          name: string
          phone: string
          status: string
        }
        Insert: {
          city?: string | null
          company_name?: string | null
          created_at?: string
          id?: string
          name: string
          phone: string
          status?: string
        }
        Update: {
          city?: string | null
          company_name?: string | null
          created_at?: string
          id?: string
          name?: string
          phone?: string
          status?: string
        }
        Relationships: []
      }
      subscription_notices: {
        Row: {
          company_id: string
          notice_key: string
          sent_at: string
        }
        Insert: {
          company_id: string
          notice_key: string
          sent_at?: string
        }
        Update: {
          company_id?: string
          notice_key?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_notices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      landlords: {
        Row: {
          color: string
          company_id: string
          created_at: string
          id: string
          name: string
        }
        Insert: {
          color?: string
          company_id: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          color?: string
          company_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "landlords_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      landmarks: {
        Row: {
          company_id: string
          created_at: string | null
          custom_icon_url: string | null
          icon: string
          id: string
          image_url: string | null
          latitude: number
          longitude: number
          name: string
        }
        Insert: {
          company_id: string
          created_at?: string | null
          custom_icon_url?: string | null
          icon?: string
          id?: string
          image_url?: string | null
          latitude: number
          longitude: number
          name: string
        }
        Update: {
          company_id?: string
          created_at?: string | null
          custom_icon_url?: string | null
          icon?: string
          id?: string
          image_url?: string | null
          latitude?: number
          longitude?: number
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "landmarks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      map_decorators: {
        Row: {
          created_at: string
          cutout_image_url: string | null
          display_order: number
          geo_bounds: Json | null
          id: string
          image_url: string
          name: string | null
          opacity: number
          project_id: string
        }
        Insert: {
          created_at?: string
          cutout_image_url?: string | null
          display_order?: number
          geo_bounds?: Json | null
          id?: string
          image_url: string
          name?: string | null
          opacity?: number
          project_id: string
        }
        Update: {
          created_at?: string
          cutout_image_url?: string | null
          display_order?: number
          geo_bounds?: Json | null
          id?: string
          image_url?: string
          name?: string | null
          opacity?: number
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "map_decorators_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      plot_charges: {
        Row: {
          charge_type: Database["public"]["Enums"]["charge_type"]
          created_at: string | null
          display_order: number
          id: string
          label: string
          plot_id: string
          value: number
        }
        Insert: {
          charge_type: Database["public"]["Enums"]["charge_type"]
          created_at?: string | null
          display_order?: number
          id?: string
          label: string
          plot_id: string
          value: number
        }
        Update: {
          charge_type?: Database["public"]["Enums"]["charge_type"]
          created_at?: string | null
          display_order?: number
          id?: string
          label?: string
          plot_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "plot_charges_plot_id_fkey"
            columns: ["plot_id"]
            isOneToOne: false
            referencedRelation: "plots"
            referencedColumns: ["id"]
          },
        ]
      }
      plot_documents: {
        Row: {
          created_at: string | null
          display_name: string
          file_url: string
          id: string
          plot_id: string
        }
        Insert: {
          created_at?: string | null
          display_name: string
          file_url: string
          id?: string
          plot_id: string
        }
        Update: {
          created_at?: string | null
          display_name?: string
          file_url?: string
          id?: string
          plot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plot_documents_plot_id_fkey"
            columns: ["plot_id"]
            isOneToOne: false
            referencedRelation: "plots"
            referencedColumns: ["id"]
          },
        ]
      }
      plot_images: {
        Row: {
          created_at: string | null
          display_order: number
          id: string
          image_url: string
          plot_id: string
        }
        Insert: {
          created_at?: string | null
          display_order?: number
          id?: string
          image_url: string
          plot_id: string
        }
        Update: {
          created_at?: string | null
          display_order?: number
          id?: string
          image_url?: string
          plot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plot_images_plot_id_fkey"
            columns: ["plot_id"]
            isOneToOne: false
            referencedRelation: "plots"
            referencedColumns: ["id"]
          },
        ]
      }
      plot_landlords: {
        Row: {
          landlord_id: string
          plot_id: string
        }
        Insert: {
          landlord_id: string
          plot_id: string
        }
        Update: {
          landlord_id?: string
          plot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plot_landlords_landlord_id_fkey"
            columns: ["landlord_id"]
            isOneToOne: false
            referencedRelation: "landlords"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plot_landlords_plot_id_fkey"
            columns: ["plot_id"]
            isOneToOne: false
            referencedRelation: "plots"
            referencedColumns: ["id"]
          },
        ]
      }
      plots: {
        Row: {
          area_sqft: number | null
          boundaries_description: string | null
          cost_per_sqft: number | null
          created_at: string | null
          depth_ft: number | null
          facing: Database["public"]["Enums"]["plot_facing"] | null
          id: string
          phase_name: string | null
          plot_identifier: string
          polygon_coordinates: Json | null
          project_id: string
          site_dimension: Json | null
          status: Database["public"]["Enums"]["plot_status"]
          status_changed_at: string | null
          survey_number: string | null
          total_price: number | null
          tour_360_url: string | null
          updated_at: string | null
          width_ft: number | null
        }
        Insert: {
          area_sqft?: number | null
          boundaries_description?: string | null
          cost_per_sqft?: number | null
          created_at?: string | null
          depth_ft?: number | null
          facing?: Database["public"]["Enums"]["plot_facing"] | null
          id?: string
          phase_name?: string | null
          plot_identifier: string
          polygon_coordinates?: Json | null
          project_id: string
          site_dimension?: Json | null
          status?: Database["public"]["Enums"]["plot_status"]
          status_changed_at?: string | null
          survey_number?: string | null
          total_price?: number | null
          tour_360_url?: string | null
          updated_at?: string | null
          width_ft?: number | null
        }
        Update: {
          area_sqft?: number | null
          boundaries_description?: string | null
          cost_per_sqft?: number | null
          created_at?: string | null
          depth_ft?: number | null
          facing?: Database["public"]["Enums"]["plot_facing"] | null
          id?: string
          phase_name?: string | null
          plot_identifier?: string
          polygon_coordinates?: Json | null
          project_id?: string
          site_dimension?: Json | null
          status?: Database["public"]["Enums"]["plot_status"]
          status_changed_at?: string | null
          survey_number?: string | null
          total_price?: number | null
          tour_360_url?: string | null
          updated_at?: string | null
          width_ft?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "plots_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_documents: {
        Row: {
          category: string
          created_at: string
          display_order: number
          file_url: string
          id: string
          kind: string
          meta: string | null
          project_id: string
          title: string
        }
        Insert: {
          category: string
          created_at?: string
          display_order?: number
          file_url: string
          id?: string
          kind: string
          meta?: string | null
          project_id: string
          title: string
        }
        Update: {
          category?: string
          created_at?: string
          display_order?: number
          file_url?: string
          id?: string
          kind?: string
          meta?: string | null
          project_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          brochure_url: string | null
          company_id: string
          created_at: string | null
          description: string | null
          floating_plane_image_url: string | null
          geo_bounds: Json | null
          hero_image_url: string | null
          id: string
          is_published: boolean | null
          latitude: number | null
          longitude: number | null
          map_overlay_image_url: string | null
          map_view_enabled: boolean
          name: string
          site_plan_height: number | null
          site_plan_image_url: string | null
          site_plan_width: number | null
          slug: string
          thumbnail_url: string | null
          tile_images: Json
        }
        Insert: {
          brochure_url?: string | null
          company_id: string
          created_at?: string | null
          description?: string | null
          floating_plane_image_url?: string | null
          geo_bounds?: Json | null
          hero_image_url?: string | null
          id?: string
          is_published?: boolean | null
          latitude?: number | null
          longitude?: number | null
          map_overlay_image_url?: string | null
          map_view_enabled?: boolean
          name: string
          site_plan_height?: number | null
          site_plan_image_url?: string | null
          site_plan_width?: number | null
          slug: string
          thumbnail_url?: string | null
          tile_images?: Json
        }
        Update: {
          brochure_url?: string | null
          company_id?: string
          created_at?: string | null
          description?: string | null
          floating_plane_image_url?: string | null
          geo_bounds?: Json | null
          hero_image_url?: string | null
          id?: string
          is_published?: boolean | null
          latitude?: number | null
          longitude?: number | null
          map_overlay_image_url?: string | null
          map_view_enabled?: boolean
          name?: string
          site_plan_height?: number | null
          site_plan_image_url?: string | null
          site_plan_width?: number | null
          slug?: string
          thumbnail_url?: string | null
          tile_images?: Json
        }
        Relationships: [
          {
            foreignKeyName: "projects_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      site_visit_bookings: {
        Row: {
          company_id: string | null
          created_at: string | null
          id: string
          name: string
          phone: string
          plot_id: string | null
          preferred_date: string | null
          preferred_time_slot: Database["public"]["Enums"]["time_slot"] | null
          project_id: string | null
        }
        Insert: {
          company_id?: string | null
          created_at?: string | null
          id?: string
          name: string
          phone: string
          plot_id?: string | null
          preferred_date?: string | null
          preferred_time_slot?: Database["public"]["Enums"]["time_slot"] | null
          project_id?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string | null
          id?: string
          name?: string
          phone?: string
          plot_id?: string | null
          preferred_date?: string | null
          preferred_time_slot?: Database["public"]["Enums"]["time_slot"] | null
          project_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_visit_bookings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_visit_bookings_plot_id_fkey"
            columns: ["plot_id"]
            isOneToOne: false
            referencedRelation: "plots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_visit_bookings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      submission_events: {
        Row: {
          created_at: string
          device_id: string | null
          id: string
          ip_hash: string | null
          kind: string
          phone: string
        }
        Insert: {
          created_at?: string
          device_id?: string | null
          id?: string
          ip_hash?: string | null
          kind: string
          phone: string
        }
        Update: {
          created_at?: string
          device_id?: string | null
          id?: string
          ip_hash?: string | null
          kind?: string
          phone?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_submission_quota: {
        Args: {
          p_device_id: string
          p_ip_hash: string
          p_kind: string
          p_phone: string
        }
        Returns: Json
      }
      company_is_active: { Args: { target: string }; Returns: boolean }
      run_subscription_lifecycle: {
        Args: { grace_days?: number; buffer_days?: number }
        Returns: { company_id: string; action: string }[]
      }
    }
    Enums: {
      charge_type: "percentage" | "flat" | "per_sqft"
      plot_facing:
        | "North"
        | "South"
        | "East"
        | "West"
        | "North-East"
        | "North-West"
        | "South-East"
        | "South-West"
      plot_status: "available" | "booked" | "blocked" | "sold" | "negotiation"
      time_slot: "morning" | "afternoon" | "evening"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      charge_type: ["percentage", "flat", "per_sqft"],
      plot_facing: [
        "North",
        "South",
        "East",
        "West",
        "North-East",
        "North-West",
        "South-East",
        "South-West",
      ],
      plot_status: ["available", "booked", "blocked", "sold", "negotiation"],
      time_slot: ["morning", "afternoon", "evening"],
    },
  },
} as const
