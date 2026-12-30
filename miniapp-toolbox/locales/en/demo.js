// English strings: demo mode banner, setup guide page and demo related messages
module.exports = {
  demoUi: {
    bannerText: 'Demo mode: replies are canned examples, CloudBase is not called',
    bannerAction: 'How to enable real AI',
    setupTitle: 'Setup guide',
    setupModeLabel: 'Current mode',
    modeDemo: 'Demo mode (no environment ID configured)',
    modeReal: 'Real mode (environment ID configured)',
    setupIntro:
      'Without a CloudBase environment the mini program starts in demo mode: chat returns canned replies, image generation returns a local placeholder, and no quota is used.',
    stepsTitle: 'Steps to enable real AI',
    steps: [
      'Copy config.example.js in the project root and name the copy config.js (it is listed in .gitignore and will not be committed).',
      'Fill in your own mini program appid and CloudBase environment ID (envId) in config.js.',
      'Change appid in project.config.json to your own AppID. Do not use guest mode in WeChat DevTools.',
      'Enable CloudBase in DevTools, set the base library to 3.17.4 or later, and recompile.',
      "Come back to this page and check the mode reads 'Real mode'. The banner then disappears."
    ],
    judgeTitle: 'How to tell which mode is active',
    judge:
      'If the environment ID is empty or still a placeholder such as your-xxx or <xxx>, the app is in demo mode. A real environment ID means real mode.',
    quotaTitle: 'About quota',
    quota:
      'Quota rules depend on how the call is made: directly from the mini program base library, from the mini program through a cloud function or CloudBase Run, or from the CloudBase console. Each has its own rules. Check the CloudBase console and do not enable paid plans.',
    copyPath: 'Copy file name',
    copied: 'Copied config.example.js',
    back: 'Back',
    demoTag: 'Demo',
    clearDemo: 'Clear demo data',
    clearDemoDone: 'Demo data cleared',
    clearDemoNone: 'No demo data to clear',
    imageNote: 'Demo mode: this is a local placeholder, not an AI result'
  }
};
