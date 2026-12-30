// English strings: the All-in-One Toolbox brand, the template pack and home settings pages, and strings added to
// or rewritten on existing pages (sections with the same name are merged key by key)
module.exports = {
  common: {
    appName: 'All-in-One Toolbox'
  },
  home: {
    toolsTitle: 'My tools',
    pinsEdit: 'Edit',
    pinsAdd: 'Add',
    greetName: '{greeting}, {name}',
    dayUnit: 'd',
    recentEmptyDesc: 'Tools and copy templates you use will show up here'
  },
  settings: {
    personalTitle: 'Personalize',
    personalHint: 'Choose what Copy Studio, chat presets and Home show.',
    packsEntry: 'Template packs',
    homeEntry: 'Home screen',
    packsOn: 'On: {names}',
    nameSep: ', ',
    homeWithName: 'Name "{name}" · {n}/{max} tools',
    homeNoName: 'No name · {n}/{max} tools'
  },
  copy: {
    packSummary: '{n} of {total} template packs on',
    focusPre: 'Showing: ',
    focusAll: 'Show all',
    managePacks: 'Manage template packs'
  },
  backup: {
    exportHint:
      'Includes settings (template packs, home tools and your name), chats, favorites, usage, image records, countdowns and drafts. No image files and no keys.',
    sumCountdowns: '{n} countdowns'
  },
  backupCheck: {
    packs: 'Template pack settings are malformed',
    pins: 'Home tool settings are malformed',
    nickname: 'The name setting is malformed'
  },
  about: {
    privacy1:
      "By default, chats, favorites, gallery records, countdowns, settings (including template packs, home tools and your name) and usage stay in this phone's local mini program storage. Nothing is uploaded to our server (there is no server). Only if you turn on Settings → Cloud sync (beta) are chats, favorites, gallery prompts, copy drafts, settings (except the theme) and daily usage synced to this mini program's own CloudBase environment; you can turn it off, export or delete that data at any time. All 19 tools compute on the device without network access.",
    tagline: 'Ready to use: AI chat, images, industry copy template packs and 19 local tools',
    basedOn: 'Built on the open-source template cloudbase-miniapp-ai-starter, MIT license',
    limitNote:
      'If your mini program is registered to an individual: official AI Q&A features require the "deep synthesis" category, which individuals cannot get, so it only suits personal use in the trial version and cannot be published. Organizations should confirm the service category, filing and content safety rules before going live.'
  },
  packsPage: {
    navTitle: 'Template packs',
    errorTitle: 'Could not read template pack settings',
    intro:
      'Turn on the packs you need. A pack adds its templates to Copy Studio, a shortcut to the Home features, and its preset to AI chat. Turning a pack off only hides it; drafts and favorites stay.',
    always: 'Always on',
    templatesLabel: 'Templates',
    presetsLabel: 'Chat presets',
    countText: '{n} templates · {m} chat presets',
    foot: 'Pack settings are saved on this device and included in Data backup.',
    openCopy: 'Open Copy Studio',
    unknown: 'This template pack does not exist',
    alwaysOn: 'The General office pack is always on',
    onToast: '{name} is on',
    offToast: '{name} is off',
    offToastPins: '{name} is off; {n} templates in My tools are hidden for now'
  },
  personalize: {
    navTitle: 'Home screen',
    errorTitle: 'Could not read settings',
    nameTitle: 'Your name',
    nameHint: 'Optional. With a name, the greeting reads like "Good morning, Zhang San".',
    namePh: 'e.g. Zhang San (up to 12 characters)',
    previewPre: 'Home shows: ',
    saveName: 'Save name',
    clearName: 'Clear name',
    nameLong: 'The name can be at most {n} characters',
    nameSaved: 'Name saved',
    nameCleared: 'Name cleared',
    pinsTitle: 'My tools',
    countText: '{n}/{max} pinned',
    pinsHint: 'Shown in the My tools grid on Home. Pin tools or copy templates and use the arrows to reorder.',
    pinsEmptyTitle: 'Nothing pinned yet',
    pinsEmptyDesc: 'Pick a few tools or templates below',
    hiddenNote: 'Its template pack is off, so it is hidden on Home',
    kindTool: 'Tool',
    kindCopy: 'Copy template',
    moveUp: 'Move up',
    moveDown: 'Move down',
    remove: 'Remove',
    reset: 'Restore defaults',
    resetTitle: 'Restore default tools',
    resetBody: 'My tools will go back to the default set and replace your current picks. Continue?',
    resetBtn: 'Restore',
    resetDone: 'Defaults restored',
    addTitle: 'Add to My tools',
    addHint: 'Tap to add, tap again to remove',
    fullHint: 'All 8 slots are used. Remove one before adding',
    tab_tool: 'Tools',
    tab_copy: 'Templates',
    toolsGroup: 'All tools ({n})',
    morePacks: 'Want more templates? Turn on template packs',
    added: 'Added to Home',
    removed: 'Removed from Home',
    pinUnknown: 'This tool or template does not exist',
    pinDup: 'Already pinned',
    pinFull: 'At most {n} can be pinned. Remove one first'
  }
};
