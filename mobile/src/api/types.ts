/**
 * Hand-maintained contracts for the endpoints this phase uses.
 * `npm run generate:types` writes the full OpenAPI schema to ./generated/schema.d.ts for reference.
 */
export interface User {
  id: number;
  uid: string;
  username: string;
  display_name: string;
  email: string;
  email_verified: boolean;
  avatar: string | null;
}

export interface MobileSession {
  token_type: 'Bearer';
  session_token: string;
  expires_at: string; // ISO-8601, UTC
  expires_in: number; // seconds
  user: User;
}

export interface MeResponse extends User {
  expires_at: string;
}

export interface SignupInput {
  display_name: string;
  username: string;
  email: string;
  password: string;
  confirm_password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface Deck {
  id: number;
  title: string;
  card_count: number;
  visibility: 'private' | 'unlisted' | 'public' | string;
  share_token: string | null;
  created_at: string;
  updated_at: string;
}
