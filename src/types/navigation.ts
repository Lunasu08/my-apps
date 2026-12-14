export type ThemeMode = 'light' | 'dark';

export type AppPortal = 'child' | 'parent';

export type ChildScreenId =
  | 'child_home'
  | 'child_tasks'
  | 'child_submissions'
  | 'child_wallet'
  | 'child_wishes'
  | 'child_stars'
  | 'child_select';

export type ParentScreenId =
  | 'parent_home'
  | 'parent_tasks'
  | 'parent_reviews'
  | 'parent_requests'
  | 'parent_reports'
  | 'parent_settings'
  | 'parent_billing'
  | 'parent_admin'
  | 'parent_legal'
  | 'parent_auth';

export type ScreenId = ChildScreenId | ParentScreenId;
