export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      ai_call_contents: {
        Row: {
          call_id: string;
          course_id: string | null;
          material_id: string | null;
          owner: string;
          request: NonNullable<Json>;
          response: Json | null;
        };
        ComputedFields: never;
        Insert: {
          call_id: string;
          course_id?: string | null;
          material_id?: string | null;
          owner: string;
          request: NonNullable<Json>;
          response?: Json | null;
        };
        Update: {
          call_id?: string;
          course_id?: string | null;
          material_id?: string | null;
          owner?: string;
          request?: NonNullable<Json>;
          response?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_call_contents_call_id_fkey";
            columns: ["call_id"];
            isOneToOne: true;
            referencedRelation: "ai_usage";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_call_contents_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_call_contents_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_call_contents_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_task_settings: {
        Row: {
          effort: string | null;
          enabled: boolean | null;
          instructions: string | null;
          model_id: string | null;
          owner: string;
          task: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          effort?: string | null;
          enabled?: boolean | null;
          instructions?: string | null;
          model_id?: string | null;
          owner?: string;
          task: string;
          updated_at?: string;
        };
        Update: {
          effort?: string | null;
          enabled?: boolean | null;
          instructions?: string | null;
          model_id?: string | null;
          owner?: string;
          task?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_task_settings_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_usage: {
        Row: {
          app_commit: string | null;
          cached_input_tokens: number;
          cost_usd: number;
          course_id: string | null;
          created_at: string;
          effort: string | null;
          estimated: boolean;
          failure: string | null;
          finish_reason: string | null;
          finished_at: string | null;
          gateway_cost_usd: number | null;
          id: string;
          input_tokens: number;
          model_id: string;
          output_tokens: number;
          owner: string;
          prompt_version: string | null;
          reasoning_tokens: number;
          run_id: string | null;
          run_kind: string | null;
          task: string;
        };
        ComputedFields: never;
        Insert: {
          app_commit?: string | null;
          cached_input_tokens?: number;
          cost_usd: number;
          course_id?: string | null;
          created_at?: string;
          effort?: string | null;
          estimated?: boolean;
          failure?: string | null;
          finish_reason?: string | null;
          finished_at?: string | null;
          gateway_cost_usd?: number | null;
          id?: string;
          input_tokens: number;
          model_id: string;
          output_tokens: number;
          owner: string;
          prompt_version?: string | null;
          reasoning_tokens?: number;
          run_id?: string | null;
          run_kind?: string | null;
          task: string;
        };
        Update: {
          app_commit?: string | null;
          cached_input_tokens?: number;
          cost_usd?: number;
          course_id?: string | null;
          created_at?: string;
          effort?: string | null;
          estimated?: boolean;
          failure?: string | null;
          finish_reason?: string | null;
          finished_at?: string | null;
          gateway_cost_usd?: number | null;
          id?: string;
          input_tokens?: number;
          model_id?: string;
          output_tokens?: number;
          owner?: string;
          prompt_version?: string | null;
          reasoning_tokens?: number;
          run_id?: string | null;
          run_kind?: string | null;
          task?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_usage_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_usage_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      chunks: {
        Row: {
          course_id: string;
          created_at: string;
          heading: string | null;
          id: string;
          label: string;
          markdown: string;
          material_id: string;
          owner: string;
          page_from: number;
          page_to: number;
          position: number;
        };
        ComputedFields: never;
        Insert: {
          course_id: string;
          created_at?: string;
          heading?: string | null;
          id?: string;
          label: string;
          markdown: string;
          material_id: string;
          owner: string;
          page_from: number;
          page_to: number;
          position: number;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          heading?: string | null;
          id?: string;
          label?: string;
          markdown?: string;
          material_id?: string;
          owner?: string;
          page_from?: number;
          page_to?: number;
          position?: number;
        };
        Relationships: [
          {
            foreignKeyName: "chunks_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chunks_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chunks_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      course_files: {
        Row: {
          content: string;
          course_id: string;
          name: string;
          owner: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          content: string;
          course_id: string;
          name: string;
          owner?: string;
          updated_at?: string;
        };
        Update: {
          content?: string;
          course_id?: string;
          name?: string;
          owner?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "course_files_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "course_files_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      courses: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          owner: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          owner?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          owner?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "courses_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      events: {
        Row: {
          course_id: string | null;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          material_id: string | null;
          owner: string;
          run_id: string | null;
          run_kind: string | null;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          course_id?: string | null;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          material_id?: string | null;
          owner?: string;
          run_id?: string | null;
          run_kind?: string | null;
          type: string;
        };
        Update: {
          course_id?: string | null;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          material_id?: string | null;
          owner?: string;
          run_id?: string | null;
          run_kind?: string | null;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "events_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      material_pages: {
        Row: {
          created_at: string;
          id: string;
          language: string | null;
          material_id: string;
          notes: string | null;
          owner: string;
          page_number: number;
          pictures: Json | null;
          skipped: string | null;
          units: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          language?: string | null;
          material_id: string;
          notes?: string | null;
          owner: string;
          page_number: number;
          pictures?: Json | null;
          skipped?: string | null;
          units: NonNullable<Json>;
        };
        Update: {
          created_at?: string;
          id?: string;
          language?: string | null;
          material_id?: string;
          notes?: string | null;
          owner?: string;
          page_number?: number;
          pictures?: Json | null;
          skipped?: string | null;
          units?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "material_pages_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "material_pages_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      materials: {
        Row: {
          course_id: string;
          created_at: string;
          heartbeat_at: string;
          id: string;
          language: string | null;
          media_type: string;
          name: string;
          notes: string | null;
          owner: string;
          pages_done: number;
          pages_total: number | null;
          parse_failure: string | null;
          parse_start_failed: boolean;
          parse_status: string;
          position: number;
          replaces_id: string | null;
          size_bytes: number;
          storage_path: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          course_id: string;
          created_at?: string;
          heartbeat_at?: string;
          id?: string;
          language?: string | null;
          media_type: string;
          name: string;
          notes?: string | null;
          owner?: string;
          pages_done?: number;
          pages_total?: number | null;
          parse_failure?: string | null;
          parse_start_failed?: boolean;
          parse_status?: string;
          position?: number;
          replaces_id?: string | null;
          size_bytes: number;
          storage_path: string;
          updated_at?: string;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          heartbeat_at?: string;
          id?: string;
          language?: string | null;
          media_type?: string;
          name?: string;
          notes?: string | null;
          owner?: string;
          pages_done?: number;
          pages_total?: number | null;
          parse_failure?: string | null;
          parse_start_failed?: boolean;
          parse_status?: string;
          position?: number;
          replaces_id?: string | null;
          size_bytes?: number;
          storage_path?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "materials_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "materials_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "materials_replaces_id_fkey";
            columns: ["replaces_id", "course_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id", "course_id"];
          },
        ];
      };
      preparations: {
        Row: {
          attempt: number;
          course_id: string;
          created_at: string;
          failure: string | null;
          heartbeat_at: string;
          material_ids: string[] | null;
          owner: string;
          progress: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          attempt?: number;
          course_id: string;
          created_at?: string;
          failure?: string | null;
          heartbeat_at?: string;
          material_ids?: string[] | null;
          owner?: string;
          progress?: string | null;
          status?: string;
        };
        Update: {
          attempt?: number;
          course_id?: string;
          created_at?: string;
          failure?: string | null;
          heartbeat_at?: string;
          material_ids?: string[] | null;
          owner?: string;
          progress?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "preparations_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: true;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "preparations_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          developer: boolean;
          display_name: string | null;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          developer?: boolean;
          display_name?: string | null;
          id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          developer?: boolean;
          display_name?: string | null;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sessions: {
        Row: {
          chat: NonNullable<Json>;
          course_id: string;
          created_at: string;
          failure: string | null;
          heartbeat_at: string;
          id: string;
          kind: string;
          materials_seen_at: string;
          messages: NonNullable<Json>;
          owner: string;
          progress: string | null;
          step: string | null;
          topic: string | null;
          turn: number;
          working: boolean;
        };
        ComputedFields: never;
        Insert: {
          chat?: NonNullable<Json>;
          course_id: string;
          created_at?: string;
          failure?: string | null;
          heartbeat_at?: string;
          id?: string;
          kind: string;
          materials_seen_at?: string;
          messages?: NonNullable<Json>;
          owner?: string;
          progress?: string | null;
          step?: string | null;
          topic?: string | null;
          turn?: number;
          working?: boolean;
        };
        Update: {
          chat?: NonNullable<Json>;
          course_id?: string;
          created_at?: string;
          failure?: string | null;
          heartbeat_at?: string;
          id?: string;
          kind?: string;
          materials_seen_at?: string;
          messages?: NonNullable<Json>;
          owner?: string;
          progress?: string | null;
          step?: string | null;
          topic?: string | null;
          turn?: number;
          working?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "sessions_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessions_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      tasks: {
        Row: {
          answer: string | null;
          answered_at: string | null;
          course_id: string;
          created_at: string;
          earlier: NonNullable<Json>;
          feedback: string | null;
          figures: NonNullable<Json>;
          given_up_at: string | null;
          helped: boolean;
          id: string;
          kind: string;
          material_ids: string[];
          mistake: string | null;
          owner: string;
          solution: string;
          source: string | null;
          text: string;
          topic: string;
          verdict: string | null;
        };
        ComputedFields: never;
        Insert: {
          answer?: string | null;
          answered_at?: string | null;
          course_id: string;
          created_at?: string;
          earlier?: NonNullable<Json>;
          feedback?: string | null;
          figures?: NonNullable<Json>;
          given_up_at?: string | null;
          helped?: boolean;
          id?: string;
          kind: string;
          material_ids?: string[];
          mistake?: string | null;
          owner?: string;
          solution?: string;
          source?: string | null;
          text: string;
          topic: string;
          verdict?: string | null;
        };
        Update: {
          answer?: string | null;
          answered_at?: string | null;
          course_id?: string;
          created_at?: string;
          earlier?: NonNullable<Json>;
          feedback?: string | null;
          figures?: NonNullable<Json>;
          given_up_at?: string | null;
          helped?: boolean;
          id?: string;
          kind?: string;
          material_ids?: string[];
          mistake?: string | null;
          owner?: string;
          solution?: string;
          source?: string | null;
          text?: string;
          topic?: string;
          verdict?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_owner_fkey";
            columns: ["owner"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      begin_dictation: {
        Args: {
          cost_usd: number;
          course_id?: string;
          model_id: string;
          request: Json;
        };
        Returns: string;
      };
      clear_course_data: {
        Args: { course_id: string; what: string };
        Returns: string;
      };
      finish_dictation: {
        Args: {
          call_id: string;
          failure?: string;
          gateway_cost_usd?: number;
          response: Json;
        };
        Returns: undefined;
      };
      given_up_solution: { Args: { task_id: string }; Returns: string };
      move_material: {
        Args: { p_direction: string; p_material_id: string };
        Returns: boolean;
      };
      queue_material_parse: { Args: { material_id: string }; Returns: boolean };
      record_parse_start_failure: {
        Args: { material_id: string };
        Returns: boolean;
      };
      replace_material_chunks: {
        Args: { p_chunks: Json; p_material_id: string };
        Returns: undefined;
      };
      store_course_files: {
        Args: { course: string; files: Json; folder?: string; seen: Json };
        Returns: boolean;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
