import { vapidPublicKey } from '@/lib/push'
import { SettingsView } from './settings-view'

// Server wrapper: hands the VAPID public key (only ever the public
// half) to the client view so it can subscribe this device to web
// push. Null when push is unconfigured — the view hides the section.
export default function SettingsPage() {
  return <SettingsView vapidPublicKey={vapidPublicKey()} />
}
