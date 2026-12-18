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
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormLabel,
} from '@/components/ui/form'
import { Switch } from '@/components/ui/switch'

import {
  SettingsControlChildren,
  SettingsForm,
  SettingsSwitchContent,
  SettingsControlGroup,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'
import {
  SIDEBAR_GROUPS_DEFAULT,
  SIDEBAR_MODULES_DEFAULT,
  type SidebarGroupsConfig,
  type SidebarModulesAdminConfig,
  type SidebarSectionConfig,
  serializeSidebarModulesAdmin,
} from './config'

type SidebarModulesSectionProps = {
  config: SidebarModulesAdminConfig
  groups: SidebarGroupsConfig
  initialSerialized: string
  selfServiceEnabled: boolean
}

type SidebarFormValues = Record<
  string,
  SidebarSectionConfig | SidebarGroupsConfig
>

type SidebarModuleEntry = {
  section: string
  moduleKey: string
  title: string
  description: string
}

// The cards below mirror the real sidebar groups one-to-one. Entry switches
// keep writing the historical area section keys
// (chat/console/personal/admin) so stored configs stay compatible; only the
// area `enabled` switches are gone — group visibility now lives solely on
// the per-group switches.
const KNOWN_AREA_KEYS = new Set(['chat', 'console', 'personal', 'admin'])

const KNOWN_CONSOLE_MODULES = new Set([
  'overview',
  'pricing',
  'token',
  'log',
  'audit',
  'midjourney',
  'task',
  'detail',
])
const KNOWN_CHAT_MODULES = new Set(['playground', 'chat'])
const KNOWN_PERSONAL_MODULES = new Set(['topup', 'personal', 'security'])
const KNOWN_ADMIN_MODULES = new Set([
  'channel',
  'models',
  'user',
  'redemption',
  'setting',
  'subscription',
])

const toTitleCase = (value: string) =>
  value
    .replaceAll(/[_-]+/g, ' ')
    .replaceAll(/\b\w/g, (char) => char.toUpperCase())

export function SidebarModulesSection({
  config,
  groups,
  initialSerialized,
  selfServiceEnabled,
}: SidebarModulesSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  // The self-service toggle saves instantly, outside the SidebarModulesAdmin
  // form below.
  const [selfService, setSelfService] = useState(selfServiceEnabled)

  useEffect(() => {
    setSelfService(selfServiceEnabled)
  }, [selfServiceEnabled])

  const handleSelfServiceChange = async (checked: boolean) => {
    const previous = selfService
    setSelfService(checked)
    try {
      await updateOption.mutateAsync({
        key: 'SidebarModulesSelfServiceEnabled',
        value: String(checked),
      })
    } catch (e) {
      setSelfService(previous)
      throw e
    }
  }

  const groupCards: {
    id: string
    title: string
    extrasFrom?: string
    knownModules: Set<string>
    entries: SidebarModuleEntry[]
  }[] = [
    {
      id: 'overview',
      title: t('Overview'),
      knownModules: KNOWN_CONSOLE_MODULES,
      entries: [
        {
          section: 'console',
          moduleKey: 'overview',
          title: t('Overview'),
          description: t('Overview page entry'),
        },
      ],
    },
    {
      id: 'model-square',
      title: t('Model Square'),
      knownModules: KNOWN_CONSOLE_MODULES,
      entries: [
        {
          section: 'console',
          moduleKey: 'pricing',
          title: t('Model Square'),
          description: t('Model pricing page entry'),
        },
      ],
    },
    {
      id: 'chat',
      title: t('Chat'),
      extrasFrom: 'chat',
      knownModules: KNOWN_CHAT_MODULES,
      entries: [
        {
          section: 'chat',
          moduleKey: 'playground',
          title: t('Experience Center'),
          description: t('Experiment with prompts and models in real time.'),
        },
        {
          section: 'chat',
          moduleKey: 'chat',
          title: t('Chat'),
          description: t('Access previous conversations and start new ones.'),
        },
      ],
    },
    {
      id: 'develop',
      title: t('Develop'),
      extrasFrom: 'console',
      knownModules: KNOWN_CONSOLE_MODULES,
      entries: [
        {
          section: 'console',
          moduleKey: 'token',
          title: t('Token management'),
          description: t('Create, revoke, and audit API tokens.'),
        },
        {
          section: 'console',
          moduleKey: 'log',
          title: t('Usage logs'),
          description: t('Detailed request logs for investigations.'),
        },
        {
          section: 'console',
          moduleKey: 'audit',
          title: t('Audit Logs'),
          description: t('Login, security and access records'),
        },
        {
          section: 'console',
          moduleKey: 'midjourney',
          title: t('Drawing logs'),
          description: t('History of MjProxy-style image tasks.'),
        },
        {
          section: 'console',
          moduleKey: 'task',
          title: t('Task logs'),
          description: t('Background job tracker for queued work.'),
        },
        {
          section: 'console',
          moduleKey: 'detail',
          title: t('Dashboard'),
          description: t('Aggregated usage metrics and trend charts.'),
        },
      ],
    },
    {
      id: 'account',
      title: t('Account'),
      extrasFrom: 'personal',
      knownModules: KNOWN_PERSONAL_MODULES,
      entries: [
        {
          section: 'personal',
          moduleKey: 'topup',
          title: t('Wallet'),
          description: t('Top up balance and view billing history.'),
        },
        {
          section: 'personal',
          moduleKey: 'personal',
          title: t('Profile'),
          description: t('Personal settings and profile management.'),
        },
        {
          section: 'personal',
          moduleKey: 'security',
          title: t('Security & Access'),
          description: t('Manage your security settings and account access'),
        },
      ],
    },
    {
      id: 'admin',
      title: t('Admin'),
      extrasFrom: 'admin',
      knownModules: KNOWN_ADMIN_MODULES,
      entries: [
        {
          section: 'admin',
          moduleKey: 'channel',
          title: t('Channels'),
          description: t('Configure upstream providers and routing.'),
        },
        {
          section: 'admin',
          moduleKey: 'models',
          title: t('Models'),
          description: t('Manage catalog visibility and pricing.'),
        },
        {
          section: 'admin',
          moduleKey: 'user',
          title: t('Users'),
          description: t('Administer user accounts and roles.'),
        },
        {
          section: 'admin',
          moduleKey: 'redemption',
          title: t('Redeem codes'),
          description: t('Create and review invite or credit codes.'),
        },
        {
          section: 'admin',
          moduleKey: 'subscription',
          title: t('Subscription Management'),
          description: t('Manage subscription plans and pricing.'),
        },
        {
          section: 'admin',
          moduleKey: 'setting',
          title: t('System settings'),
          description: t('Advanced platform configuration.'),
        },
      ],
    },
  ]

  const formDefaults = useMemo(() => ({ ...config, groups }), [config, groups])

  const form = useForm<SidebarFormValues>({
    defaultValues: formDefaults,
  })

  useEffect(() => {
    form.reset(formDefaults)
  }, [formDefaults, form])

  const onSubmit = async (values: SidebarFormValues) => {
    const sections: SidebarModulesAdminConfig = {}
    Object.entries(values as SidebarModulesAdminConfig).forEach(
      ([sectionKey, sectionConfig]) => {
        if (sectionKey === 'groups') return
        if (!sectionConfig || typeof sectionConfig !== 'object') return
        // The area switches are no longer configurable; the merged group
        // switches own group visibility, so save the areas as enabled.
        sections[sectionKey] = KNOWN_AREA_KEYS.has(sectionKey)
          ? { ...sectionConfig, enabled: true }
          : { ...sectionConfig }
      }
    )
    const serialized = serializeSidebarModulesAdmin(
      sections,
      values.groups as SidebarGroupsConfig | undefined
    )
    if (serialized === initialSerialized) {
      return
    }

    await updateOption.mutateAsync({
      key: 'SidebarModulesAdmin',
      value: serialized,
    })
  }

  const resetToDefault = () => {
    form.reset({ ...SIDEBAR_MODULES_DEFAULT, groups: SIDEBAR_GROUPS_DEFAULT })
  }

  // Sections outside the known areas keep their generic card so custom keys
  // written by other deployments stay configurable.
  const customSections = Object.entries(config).filter(
    ([sectionKey]) => !KNOWN_AREA_KEYS.has(sectionKey)
  )

  const renderGroupSwitch = (name: string, label: string) => (
    <FormField
      control={form.control}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      name={name as any}
      render={({ field }) => (
        <SettingsSwitchItem className='py-2'>
          <SettingsSwitchContent>
            <FormLabel>{label}</FormLabel>
          </SettingsSwitchContent>
          <FormControl>
            <Switch
              checked={Boolean(field.value)}
              onCheckedChange={field.onChange}
            />
          </FormControl>
        </SettingsSwitchItem>
      )}
    />
  )

  const renderEntrySwitch = (
    formName: string,
    entry: SidebarModuleEntry,
    disabled: boolean
  ) => (
    <FormField
      key={formName}
      control={form.control}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      name={formName as any}
      render={({ field }) => (
        <SettingsSwitchItem className='py-2'>
          <SettingsSwitchContent>
            <FormLabel>{entry.title}</FormLabel>
            <FormDescription>{entry.description}</FormDescription>
          </SettingsSwitchContent>
          <FormControl>
            <Switch
              checked={Boolean(field.value)}
              onCheckedChange={field.onChange}
              disabled={disabled}
            />
          </FormControl>
        </SettingsSwitchItem>
      )}
    />
  )

  return (
    <SettingsSection title={t('Sidebar modules')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            onReset={resetToDefault}
            isSaving={updateOption.isPending}
            resetLabel='Reset to default'
            saveLabel='Save sidebar modules'
          />
          <SettingsControlGroup>
            <SettingsSwitchItem>
              <SettingsSwitchContent>
                <FormLabel>
                  {t('Allow users to customize sidebar modules')}
                </FormLabel>
                <FormDescription>
                  {t(
                    'Let ordinary users toggle their personal sidebar modules on the profile page.'
                  )}
                </FormDescription>
              </SettingsSwitchContent>
              <FormControl>
                <Switch
                  checked={selfService}
                  disabled={updateOption.isPending}
                  onCheckedChange={(checked) =>
                    void handleSelfServiceChange(checked)
                  }
                />
              </FormControl>
            </SettingsSwitchItem>
          </SettingsControlGroup>
          {groupCards.map((card) => {
            const extraEntries = card.extrasFrom
              ? Object.entries(config[card.extrasFrom] ?? {})
                  .filter(
                    ([moduleKey]) =>
                      moduleKey !== 'enabled' &&
                      !card.knownModules.has(moduleKey)
                  )
                  .map(([moduleKey]): SidebarModuleEntry => ({
                    section: card.extrasFrom,
                    moduleKey,
                    title: toTitleCase(moduleKey),
                    description: t('Custom module'),
                  }))
              : []
            const groupEnabled = Boolean(
              form.watch(`groups.${card.id}.enabled` as never)
            )
            return (
              <SettingsControlGroup key={card.id}>
                <div className='grid gap-2'>
                  <span className='text-sm font-medium'>{card.title}</span>
                  <div className='grid gap-2 md:grid-cols-2'>
                    {renderGroupSwitch(
                      `groups.${card.id}.enabled`,
                      t('Show group')
                    )}
                    {renderGroupSwitch(
                      `groups.${card.id}.showTitle`,
                      t('Show group title')
                    )}
                  </div>
                </div>
                <SettingsControlChildren className='grid gap-3 md:grid-cols-2'>
                  {[...card.entries, ...extraEntries].map((entry) =>
                    renderEntrySwitch(
                      `${entry.section}.${entry.moduleKey}`,
                      entry,
                      !groupEnabled
                    )
                  )}
                </SettingsControlChildren>
              </SettingsControlGroup>
            )
          })}
          {customSections.map(([sectionKey, sectionConfig]) => {
            const modules = Object.entries(sectionConfig).filter(
              ([moduleKey]) => moduleKey !== 'enabled'
            )

            return (
              <SettingsControlGroup key={sectionKey}>
                <FormField
                  control={form.control}
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  name={`${sectionKey}.enabled` as any}
                  render={({ field }) => (
                    <SettingsSwitchItem>
                      <SettingsSwitchContent>
                        <FormLabel>{toTitleCase(sectionKey)}</FormLabel>
                        <FormDescription>
                          {t('Custom sidebar section')}
                        </FormDescription>
                      </SettingsSwitchContent>
                      <FormControl>
                        <Switch
                          checked={Boolean(field.value)}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </SettingsSwitchItem>
                  )}
                />

                <SettingsControlChildren className='grid gap-3 md:grid-cols-2'>
                  {modules.map(([moduleKey]) =>
                    renderEntrySwitch(
                      `${sectionKey}.${moduleKey}`,
                      {
                        section: sectionKey,
                        moduleKey,
                        title: toTitleCase(moduleKey),
                        description: t('Custom module'),
                      },
                      !form.watch(`${sectionKey}.enabled` as never)
                    )
                  )}
                </SettingsControlChildren>
              </SettingsControlGroup>
            )
          })}
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
