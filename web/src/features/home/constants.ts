/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of
the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
/**
 * Home page constants — placeholder marketing copy and data for the landing
 * design. All human-readable strings go through i18n keys in the components.
 */

// Hero — carousel slides, one per flagship model (marketing copy in the
// design style; gradients match each model's chip color)
export const HERO_SLIDES = [
  {
    model: 'DeepSeek-V4-Flash',
    subtitle:
      'Faster first-token response, lower cost — built for real-time chat and high-frequency Agent calls.',
    gradient:
      'from-teal-900 via-teal-700 to-cyan-700 dark:from-teal-300 dark:via-teal-400 dark:to-cyan-400',
  },
  {
    model: 'GLM-5.3',
    subtitle:
      'Stronger reasoning for coding and agents — built for complex tasks and everyday production workloads.',
    gradient:
      'from-cyan-900 via-cyan-700 to-sky-600 dark:from-cyan-300 dark:via-cyan-400 dark:to-sky-400',
  },
  {
    model: 'MiniMax-H3',
    subtitle:
      'High-throughput voice and multimodal inference — built to stay stable under burst traffic.',
    gradient:
      'from-amber-900 via-amber-700 to-orange-600 dark:from-amber-300 dark:via-amber-400 dark:to-orange-400',
  },
] as const

// Hero — "online now" model chips (placeholder marketing copy from the design)
export const HERO_ONLINE_MODELS = [
  { name: 'DeepSeek-V4-Flash', color: '#0f766e' },
  { name: 'GLM-5.3', color: '#0e7490' },
  { name: 'MiniMax-H3', color: '#d97706' },
] as const
