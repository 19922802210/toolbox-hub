# Real-device and DevTools checklist (to do)

[中文](DEVICE-CHECKLIST.md)

This environment has no WeChat DevTools and no real phones, so the items below were only checked in [wx-preview](../../tools/wx-preview/README.en.md) (an approximate renderer on Chromium) or in headless Chromium. They don't block merging, but each one should be checked before a module ships.

After checking an item, change its status to `Verified (device / OS / WeChat version, date)`. If it doesn't behave as expected, open an issue with screenshots and put the issue number here.

## Mini program (WeChat DevTools and real devices)

Setup: import `design-system/miniprogram/` in WeChat DevTools with base library 3.x; use "Preview" and scan the code on a phone. Use one iPhone and one Android phone, ideally plus an old Android device below 8.0.

| # | Item | How to check | Expected | Status |
|---|---|---|---|---|
| M1 | Following the system theme | Switch the system between dark and light, then return to the mini program | Pages, the custom navigation bar, the tab bar and overlays change together with no white flash; the native navigation bar and pull-down area follow `theme.json` | To do |
| M2 | Picking a theme by hand | Under Me → Appearance pick Light, Dark, then System, and switch to other tabs | Every page changes at once and the choice is remembered; variables injected through `page-meta` take effect | To do |
| M3 | Skyline rendering | Switch the demo to Skyline following WeChat's official docs, then repeat M1 and M2 | Note anything incompatible; the demo is currently designed for WebView rendering only | To do |
| M4 | Icons | Browse the overview grid, the components page and the tab bar | Icons are CSS masks (`-webkit-mask`) that follow the text color, with no boxes or blanks on Android or iOS | To do |
| M5 | Sparklines | Overview hero card, "Data cards" on the components page | `<image>` shows the SVG data URI: smooth curves with a visible gradient underneath; the data-card lines stretch to full width with a constant stroke (`vector-effect`); the left-to-right entrance plays once | To do |
| M6 | Frosted glass | Scroll up on the detail page, the AI chat composer, the floating tab bar | Areas with `backdrop-filter` are translucent and blurred; old Android devices without support fall back to an opaque background and text stays readable | To do |
| M7 | Custom navigation bar | Overview, Me and detail pages (`navigationStyle: custom`) | The title is vertically centered with the capsule button at the top right; no overlap on notch or Dynamic Island devices; on the detail page the bar turns frosted and shows the title after the hero scrolls away | To do |
| M8 | Floating tab bar and safe area | An iPhone with a home indicator, Android gesture navigation | The tab bar floats above the indicator; the last row of content is not hidden; switching tabs slides the indicator and fills the icon | To do |
| M9 | Reduce motion | iOS Settings → Accessibility → Motion → Reduce Motion; Android Developer options → Animation scale → Off, or Accessibility → Remove animations | Page entrances, grid stagger, overlays and tab bar transitions appear instantly; skeletons have no shimmer; everything still works | To do |
| M10 | Press feedback and haptics | Tap buttons, list rows and grid items; complete a to-do | Presses scale or tint the element; completing a to-do gives one light vibration (`wx.vibrateShort`) | To do |
| M11 | Pull to refresh | Pull down on the states page | In dark mode the pull-down area is dark with light loading dots; after release the list shows skeletons, recovers and says "Refreshed" | To do |
| M12 | Sharing | "Share with a colleague" on the detail page, Forward in the top-right menu | The forward sheet opens with the right title and path | To do |
| M13 | Large screens | Open on iPad or PC WeChat (`app.json` already sets `resizable`) | Content is limited to 680px and centered; the 8 overview shortcuts fit in one row; the layout survives rotation | To do |
| M14 | Fonts and narrow screens | iPhone SE (375 wide) or an Android phone of the same size | With PingFang / the system font, data-card titles and change tags don't wrap or overlap; the hero amount isn't squeezed by the sparkline | To do |
| M15 | Old base library | Set the base library to 2.9.2 in DevTools | Pages and theme switching work (Page behaviors and `page-meta` are supported from 2.9.2, the minimum; `project.config.json` defaults to 3.7.0) | To do |
| M16 | Language | Switch WeChat to English and open the demo for the first time; then switch back to Chinese under Me → Language and restart the mini program | Without a saved choice the demo follows WeChat's language; switching changes page text, built-in button labels, the tab bar and native navigation bar titles together; the choice survives a restart | To do |
| M17 | Long English text | Browse every page in English | With the device font, grid labels, the tab bar, data cards and list titles don't overlap, and overly long text ends with an ellipsis | To do |

## Web (component gallery and web modules)

Setup: double-click `design-system/gallery/index.html` (`file://`).

| # | Item | How to check | Expected | Status |
|---|---|---|---|---|
| W1 | Safari (macOS and iOS) | Open the gallery, switch themes, press each kind of button, open the bottom sheet | Looks the same as the Chromium screenshots; the `<dialog>` sheet opens and closes; the frosted top bar works | To do |
| W2 | Firefox | Same as above | Same as above; CSS mask icons display correctly | To do |
| W3 | Mobile browsers and the WeChat in-app browser | Open the gallery on a phone (for example from a static server on your LAN) | Mobile layout: top bar + floating bottom tabs; tapping a bottom tab jumps to the section without the title hiding under the top bar, and the tab highlight follows scrolling | To do |
| W4 | Older browsers | A browser without `:has()` (for example Safari 15.3 and earlier) | Only the anchor jump may leave the title under the top bar; everything else works | To do |
| W5 | Reduce motion | Turn on the system "reduce motion" setting and reload the gallery | Staggered list fades, number count-ups and sparkline drawing all show their final state immediately | To do |
| W6 | English interface | Set the browser language to English and open the gallery for the first time (no saved choice) | English is shown automatically; switching to Chinese is remembered; `aria-label`s read by screen readers are in the matching language | To do |

## Accessibility

| # | Item | How to check | Expected | Status |
|---|---|---|---|---|
| A1 | Screen reader (web) | Browse the gallery with macOS VoiceOver or Windows NVDA | Icon buttons read their `aria-label`; decorative icons and sparklines are skipped; toasts are announced | To do |
| A2 | Screen reader (mini program) | Browse the demo with iOS VoiceOver or Android TalkBack | Avatars and icon buttons read their `aria-label`; segmented controls announce the selected item | To do |
| A3 | Keyboard (web) | Use only Tab / Shift+Tab / arrow keys / Esc in the gallery | Focus rings are clearly visible; tabs and segmented controls switch with arrow keys; dialogs and sheets close with Esc; note where focus lands after closing (ideally back on the trigger button; this currently relies on the browser's default `<dialog>` handling) | To do |
