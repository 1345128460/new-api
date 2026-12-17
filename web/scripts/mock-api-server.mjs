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
 * Minimal mock API for running the frontend without a backend.
 *
 * Usage:
 *   node scripts/mock-api-server.mjs        # listens on :3000
 *   npm run dev                             # rsbuild proxies /api to :3000
 * Then open the dev server URL (e.g. http://localhost:3001).
 *
 * Only anonymous endpoints are mocked (status/setup/notice/home content).
 * Anything else returns 404 JSON; pages render their empty/error states.
 */
import http from 'node:http'

const PORT = Number(process.env.MOCK_PORT || 3000)

const status = {
  version: 'v0.0.0-mock',
  system_name: '星云拓扑',
  system_subtitle: 'NEBULA TOPOLOGY',
  logo: '/logo.png',
  footer_html: '',
  footer_contact_html:
    '<img src="/logo.png" width="72" alt="QR" /><br/>contact@example.com',
  docs_link: 'https://docs.newapi.pro',
  register_enabled: true,
  password_login_enabled: true,
  password_register_enabled: true,
  sms_verification: true,
  user_agreement_enabled: true,
  privacy_policy_enabled: true,
  icp_number: '京ICP备20260001号-1',
  police_number: '京公网安备 11010502030123号',
  telecom_license_number: '京B2-20260001',
  enabled_languages: 'en,zhCN,ja',
  announcements_enabled: false,
  setup: true,
  quota_per_unit: 500000,
  demo_site_enabled: false,
  HeaderNavModules: '',
  SidebarModulesAdmin: '',
  checkin_enabled: false,
}

const ok = (data) => JSON.stringify({ success: true, message: '', data })

http
  .createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json')
    const url = req.url.split('?')[0]
    if (url === '/api/status') {
      res.end(JSON.stringify({ success: true, message: '', data: status }))
    } else if (url === '/api/setup') {
      res.end(ok({ status: true, root_init: true, database_type: 'sqlite' }))
    } else if (url === '/api/notice' || url === '/api/home_page_content') {
      res.end(ok(''))
    } else if (url === '/api/user/groups') {
      res.end(ok([]))
    } else {
      res.statusCode = 404
      res.end(JSON.stringify({ success: false, message: 'not found' }))
    }
  })
  .listen(PORT, () => console.log(`mock api listening on http://localhost:${PORT}`))
