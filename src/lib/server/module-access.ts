import type { Role } from "@/lib/domain";

export const MODULE_KEYS = [
  "members",
  "attendance",
  "sunday_school",
  "ministries",
  "events",
  "invitations",
  "invite_registrations",
  "prayers",
  "storage",
  "accounts",
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export const MODULES: { key: ModuleKey; label: string; href: string }[] = [
  { key: "members", label: "Members", href: "/members" },
  { key: "attendance", label: "Attendance", href: "/attendance" },
  { key: "sunday_school", label: "Sunday School", href: "/sunday-school" },
  { key: "ministries", label: "Ministries", href: "/ministries" },
  { key: "events", label: "Gatherings", href: "/events" },
  { key: "invitations", label: "Invitations", href: "/invitations" },
  {
    key: "invite_registrations",
    label: "Invite registration",
    href: "/invite-registrations",
  },
  { key: "prayers", label: "Prayer support", href: "/prayers" },
  { key: "storage", label: "Storage", href: "/storage" },
  { key: "accounts", label: "Accounts", href: "/admin/users" },
];
export type ModuleOverrides = Partial<Record<ModuleKey, boolean>>;
export type PermissionAction = "view" | "create" | "update" | "delete";
export const PERMISSION_ACTIONS = ["view", "create", "update", "delete"] as const;
export type RolePermissionOverrides = Partial<
  Record<ModuleKey, Partial<Record<PermissionAction, boolean>>>
>;
export type UserPermissionOverrides = RolePermissionOverrides;
export type PermissionDefinition = {
  key: string;
  moduleKey: ModuleKey;
  action: PermissionAction;
  label: string;
  description: string;
};
export const PERMISSION_CATALOG: PermissionDefinition[] = MODULES.flatMap((module) =>
  PERMISSION_ACTIONS.map((action) => ({
    key: `${module.key}:${action}`,
    moduleKey: module.key,
    action,
    label: `${action[0].toUpperCase()}${action.slice(1)} ${module.label.toLowerCase()}`,
    description:
      action === "view"
        ? `View ${module.label.toLowerCase()} records and lists.`
        : `${action[0].toUpperCase()}${action.slice(1)} ${module.label.toLowerCase()} records.`,
  })),
);
export type ModuleAction = "create" | "update" | "delete";
export type ModuleActionAccess = Record<ModuleAction, boolean>;
export const MODULE_ACTIONS = ["create", "update", "delete"] as const;
export type ModuleActionOverrides = Partial<
  Record<ModuleKey, Partial<Record<ModuleAction, boolean>>>
>;
export type EffectiveModuleActions = Record<ModuleKey, ModuleActionAccess>;

const DEFAULT_MODULES: Record<Role, readonly ModuleKey[]> = {
  admin: MODULES.map((module) => module.key),
  leader: MODULES.filter((module) => module.key !== "accounts").map((module) => module.key),
  member: ["events", "prayers", "storage"],
};

export function isModuleKey(value: string): value is ModuleKey {
  return MODULE_KEYS.includes(value as ModuleKey);
}

export function canRoleViewModule(role: Role, moduleKey: ModuleKey): boolean {
  if (role === "admin") return true;
  if (moduleKey === "accounts") return false;
  return role === "leader" || DEFAULT_MODULES.member.includes(moduleKey);
}

export function getEffectiveModules(
  role: Role,
  overrides: ModuleOverrides = {},
  rolePermissions: RolePermissionOverrides = {},
): ModuleKey[] {
  if (role === "admin") return MODULES.map((module) => module.key);
  return MODULES.filter(
    (module) =>
      canRoleViewModule(role, module.key) &&
      (overrides[module.key] ??
        rolePermissions[module.key]?.view ??
        DEFAULT_MODULES[role].includes(module.key)),
  ).map((module) => module.key);
}

export function hasModuleAccess(
  role: Role,
  overrides: ModuleOverrides | undefined,
  moduleKey: ModuleKey,
  rolePermissions: RolePermissionOverrides = {},
): boolean {
  if (!canRoleViewModule(role, moduleKey)) return false;
  if (role === "admin") return true;
  return (
    overrides?.[moduleKey] ??
    rolePermissions[moduleKey]?.view ??
    DEFAULT_MODULES[role].includes(moduleKey)
  );
}

export function canRolePerformModuleAction(
  role: Role,
  moduleKey: ModuleKey,
  action: ModuleAction,
): boolean {
  if (role === "admin") return true;
  if (role === "leader") {
    if (moduleKey === "accounts") return false;
    if (action === "create") return true;
    if (action === "update") return true;
    return ["sunday_school", "invite_registrations", "prayers", "storage"].includes(moduleKey);
  }
  return moduleKey === "prayers" && action === "create";
}

export function hasModuleActionAccess(
  role: Role,
  moduleOverrides: ModuleOverrides | undefined,
  actionOverrides: ModuleActionOverrides | undefined,
  moduleKey: ModuleKey,
  action: ModuleAction,
  rolePermissions: RolePermissionOverrides = {},
): boolean {
  if (role === "admin") return true;
  if (!hasModuleAccess(role, moduleOverrides, moduleKey, rolePermissions)) return false;
  if (!canRolePerformModuleAction(role, moduleKey, action)) return false;
  const roleDefault =
    canRolePerformModuleAction(role, moduleKey, action) &&
    (role === "leader" || (role === "member" && moduleKey === "prayers" && action === "create"));
  return (
    actionOverrides?.[moduleKey]?.[action] ?? rolePermissions[moduleKey]?.[action] ?? roleDefault
  );
}

export function getEffectiveModuleActions(
  role: Role,
  moduleOverrides: ModuleOverrides = {},
  actionOverrides: ModuleActionOverrides = {},
  rolePermissions: RolePermissionOverrides = {},
): EffectiveModuleActions {
  return Object.fromEntries(
    MODULES.map((module) => [
      module.key,
      {
        create: hasModuleActionAccess(
          role,
          moduleOverrides,
          actionOverrides,
          module.key,
          "create",
          rolePermissions,
        ),
        update: hasModuleActionAccess(
          role,
          moduleOverrides,
          actionOverrides,
          module.key,
          "update",
          rolePermissions,
        ),
        delete: hasModuleActionAccess(
          role,
          moduleOverrides,
          actionOverrides,
          module.key,
          "delete",
          rolePermissions,
        ),
      },
    ]),
  ) as EffectiveModuleActions;
}
