import type { FamilyMemberRole } from '@/src/types/domain';

export interface ParentCapabilities {
  role: FamilyMemberRole;
  isReadOnly: boolean;
  canReviewSubmissions: boolean;
  canCorrectReviews: boolean;
  canCloseDay: boolean;
  canManagePausedDays: boolean;
  canCreateAndEditTasks: boolean;
  canDeactivateTasks: boolean;
  canManageCashAndWishes: boolean;
  canAdjustWallet: boolean;
  canChangePointRate: boolean;
  canManageMembers: boolean;
  canManageBilling: boolean;
}

/**
 * §3. Гэр бүлийн гишүүний эрхийн матриц (UI + адаптер талд ижил мөрдөнө).
 * - owner (Эзэн): Бүх эрх нээлттэй
 * - guardian (Туслагч): Даалгавар, шалгалт, өдөр хаалт, мөнгө/хүсэл нээлттэй; ханш/гишүүн/багц хаалттай
 * - viewer (Зөвхөн харах): Бүх бичилт/өөрчлөлтийн эрх хаалттай
 */
export function getParentCapabilities(
  role: FamilyMemberRole,
): ParentCapabilities {
  if (role === 'owner') {
    return {
      role,
      isReadOnly: false,
      canReviewSubmissions: true,
      canCorrectReviews: true,
      canCloseDay: true,
      canManagePausedDays: true,
      canCreateAndEditTasks: true,
      canDeactivateTasks: true,
      canManageCashAndWishes: true,
      canAdjustWallet: true,
      canChangePointRate: true,
      canManageMembers: true,
      canManageBilling: true,
    };
  }

  if (role === 'guardian') {
    return {
      role,
      isReadOnly: false,
      canReviewSubmissions: true,
      canCorrectReviews: true,
      canCloseDay: true,
      canManagePausedDays: true,
      canCreateAndEditTasks: true,
      canDeactivateTasks: true,
      canManageCashAndWishes: true,
      canAdjustWallet: true,
      canChangePointRate: false,
      canManageMembers: false,
      canManageBilling: false,
    };
  }

  return {
    role: 'viewer',
    isReadOnly: true,
    canReviewSubmissions: false,
    canCorrectReviews: false,
    canCloseDay: false,
    canManagePausedDays: false,
    canCreateAndEditTasks: false,
    canDeactivateTasks: false,
    canManageCashAndWishes: false,
    canAdjustWallet: false,
    canChangePointRate: false,
    canManageMembers: false,
    canManageBilling: false,
  };
}
