/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
export type HeaderNavAccessConfig = {
  enabled: boolean
  requireAuth: boolean
}

export type HeaderNavModulesConfig = {
  home: boolean
  console: boolean
  pricing: HeaderNavAccessConfig
  rankings: HeaderNavAccessConfig
  docs: boolean
  about: boolean
  [key: string]: boolean | HeaderNavAccessConfig
}

export type SidebarSectionConfig = {
  enabled: boolean
  [key: string]: boolean
}

export type SidebarGroupSettings = { enabled: boolean; showTitle: boolean }

export type SidebarGroupsConfig = Record<string, SidebarGroupSettings>

export type SidebarModulesAdminConfig = Record<string, SidebarSectionConfig>

export const HEADER_NAV_DEFAULT: HeaderNavModulesConfig = {
  home: true,
  console: true,
  pricing: {
    enabled: true,
    requireAuth: false,
  },
  rankings: {
    enabled: true,
    requireAuth: false,
  },
  docs: true,
  about: true,
}

export const SIDEBAR_GROUPS_DEFAULT: SidebarGroupsConfig = {
  overview: { enabled: true, showTitle: false },
  'model-square': { enabled: true, showTitle: false },
  chat: { enabled: true, showTitle: true },
  develop: { enabled: true, showTitle: true },
  account: { enabled: true, showTitle: true },
  admin: { enabled: true, showTitle: true },
}

export const SIDEBAR_MODULES_DEFAULT: SidebarModulesAdminConfig = {
  chat: {
    enabled: true,
    playground: true,
    chat: true,
  },
  console: {
    enabled: true,
    overview: true,
    detail: true,
    token: true,
    log: true,
    audit: true,
    midjourney: true,
    task: true,
    pricing: true,
  },
  personal: {
    enabled: true,
    topup: true,
    personal: true,
    security: true,
  },
  admin: {
    enabled: true,
    channel: true,
    models: true,
    redemption: true,
    user: true,
    setting: true,
    subscription: true,
  },
}

const toBoolean = (value: unknown, fallback: boolean): boolean => {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value === 1
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true' || normalized === '1') return true
    if (normalized === 'false' || normalized === '0') return false
  }
  return fallback
}

const cloneHeaderNavDefault = (): HeaderNavModulesConfig => ({
  ...HEADER_NAV_DEFAULT,
  pricing: { ...HEADER_NAV_DEFAULT.pricing },
  rankings: { ...HEADER_NAV_DEFAULT.rankings },
})

const parseAccessModule = (
  raw: unknown,
  fallback: HeaderNavAccessConfig
): HeaderNavAccessConfig => {
  if (
    typeof raw === 'boolean' ||
    typeof raw === 'string' ||
    typeof raw === 'number'
  ) {
    return {
      enabled: toBoolean(raw, fallback.enabled),
      requireAuth: fallback.requireAuth,
    }
  }
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>
    return {
      enabled: toBoolean(record.enabled, fallback.enabled),
      requireAuth: toBoolean(record.requireAuth, fallback.requireAuth),
    }
  }
  return { ...fallback }
}

const cloneSidebarDefault = (): SidebarModulesAdminConfig =>
  Object.entries(SIDEBAR_MODULES_DEFAULT).reduce<SidebarModulesAdminConfig>(
    (acc, [section, config]) => {
      acc[section] = { ...config }
      return acc
    },
    {}
  )

// Legacy `SidebarModulesAdmin` payloads governed group visibility on the
// area sections (chat/console/personal/admin.enabled) and the overview page
// on the `detail` module. Before the console layout rework the console area
// spanned the overview, model-square and develop nav groups, so its switch
// maps to all three.
const LEGACY_GROUP_AREA_KEYS: Record<string, string[]> = {
  overview: ['console'],
  'model-square': ['console'],
  chat: ['chat'],
  develop: ['console'],
  account: ['personal'],
  admin: ['admin'],
}

/**
 * Seed the current config shape from legacy values, in place.
 *
 * Gives the dedicated `console.overview` module the value the legacy
 * `console.detail` module used to carry for the overview page, so upgraded
 * deployments keep their old visibility without rewriting stored data.
 */
export function migrateLegacySidebarModules(
  parsed: Record<string, unknown>
): void {
  const legacyConsole = parsed.console
  if (
    legacyConsole &&
    typeof legacyConsole === 'object' &&
    (legacyConsole as Record<string, unknown>).overview === undefined
  ) {
    const record = legacyConsole as Record<string, unknown>
    record.overview = record.detail === false ? false : true
  }
}

export function parseHeaderNavModules(
  value: string | null | undefined
): HeaderNavModulesConfig {
  const base = cloneHeaderNavDefault()
  if (!value) {
    return base
  }
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>
    const result: HeaderNavModulesConfig = {
      ...base,
      pricing: { ...base.pricing },
      rankings: { ...base.rankings },
    }

    Object.entries(parsed).forEach(([key, raw]) => {
      if (key === 'pricing') {
        result.pricing = parseAccessModule(raw, base.pricing)
        return
      }
      if (key === 'rankings') {
        result.rankings = parseAccessModule(raw, base.rankings)
        return
      }

      if (typeof raw === 'boolean') {
        result[key] = raw
        return
      }
      if (typeof raw === 'string' || typeof raw === 'number') {
        result[key] = toBoolean(raw, Boolean(base[key]))
        return
      }
    })

    return result
  } catch {
    return base
  }
}

export function serializeHeaderNavModules(
  config: HeaderNavModulesConfig
): string {
  return JSON.stringify(config)
}

function parseSidebarGroups(
  value: unknown,
  legacyAreas?: Record<string, unknown>
): SidebarGroupsConfig {
  const raw =
    value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const result: SidebarGroupsConfig = {}

  Object.entries(SIDEBAR_GROUPS_DEFAULT).forEach(([groupKey, groupDefault]) => {
    const group = raw[groupKey] as Record<string, unknown> | undefined
    let enabled = toBoolean(group?.enabled, groupDefault.enabled)
    // Before the console layout rework, group visibility lived on the area
    // sections (chat/console/personal/admin.enabled). When the stored group
    // has no explicit enabled value, fall back to the legacy area switch so
    // upgraded deployments keep their old visibility.
    if (group?.enabled === undefined && legacyAreas) {
      const legacyKeys = LEGACY_GROUP_AREA_KEYS[groupKey] ?? [groupKey]
      if (legacyKeys.every((key) => legacyAreas[key]?.enabled === false)) {
        enabled = false
      }
    }
    result[groupKey] = {
      enabled,
      showTitle: toBoolean(group?.showTitle, groupDefault.showTitle),
    }
  })

  return result
}

export function parseSidebarModulesAdmin(
  value: string | null | undefined
): SidebarModulesAdminConfig {
  const defaults = cloneSidebarDefault()
  // If empty string, null, or undefined, use default config
  if (!value || value.trim() === '') return defaults

  try {
    const parsed = JSON.parse(value) as Record<string, unknown>
    migrateLegacySidebarModules(parsed)
    const result: SidebarModulesAdminConfig = {}

    Object.entries(parsed).forEach(([sectionKey, raw]) => {
      if (sectionKey === 'groups') return
      if (!raw || typeof raw !== 'object') return

      const defaultSection = defaults[sectionKey] ?? { enabled: true }
      const sectionConfig: SidebarSectionConfig = {
        enabled: toBoolean(
          (raw as Record<string, unknown>).enabled,
          defaultSection.enabled ?? true
        ),
      }

      Object.entries(raw as Record<string, unknown>).forEach(
        ([moduleKey, moduleValue]) => {
          if (moduleKey === 'enabled') return
          sectionConfig[moduleKey] = toBoolean(
            moduleValue,
            defaultSection[moduleKey] ?? true
          )
        }
      )

      result[sectionKey] = sectionConfig
    })

    // Merge defaults to ensure expected sections exist
    Object.entries(defaults).forEach(([sectionKey, config]) => {
      if (!result[sectionKey]) {
        result[sectionKey] = { ...config }
        return
      }

      Object.entries(config).forEach(([moduleKey, moduleValue]) => {
        if (!(moduleKey in result[sectionKey])) {
          result[sectionKey][moduleKey] = moduleValue
        }
      })
    })

    return result
  } catch {
    return defaults
  }
}

export function serializeSidebarModulesAdmin(
  config: SidebarModulesAdminConfig,
  groups?: SidebarGroupsConfig
): string {
  return JSON.stringify(groups ? { ...config, groups } : config)
}

export function parseSidebarGroupsAdmin(
  value: string | null | undefined
): SidebarGroupsConfig {
  if (!value || value.trim() === '') return parseSidebarGroups(undefined)

  try {
    const parsed = JSON.parse(value) as Record<string, unknown>
    return parseSidebarGroups(parsed.groups, parsed)
  } catch {
    return parseSidebarGroups(undefined)
  }
}
