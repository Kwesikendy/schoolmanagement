export type SearchEntityType =
  | 'student'
  | 'staff'
  | 'class'
  | 'campus'
  | 'member'
  | 'audit_log';

export interface GlobalSearchResultItem {
  id: string;
  type: SearchEntityType;
  title: string;
  subtitle: string | null;
  href: string;
  badge: string | null;
}

export interface GlobalSearchResponseDto {
  query: string;
  results: GlobalSearchResultItem[];
  total: number;
}
