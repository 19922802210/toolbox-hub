// English strings: Copy Studio (list page, editor page, the 12 templates with names, fields, options and the prompts sent to the model)
// {key} in a prompt is replaced with the value of that form field
module.exports = {
  copy: {
    navTitle: 'Copy Studio',
    searchPlaceholder: 'Search templates, e.g. weekly, leave',
    emptyTitle: 'No templates found',
    emptyDesc: 'Try another keyword, or clear the filters',
    clearFilter: 'Clear filters',
    all: 'All',
    categories: { office: 'Office', marketing: 'Marketing', language: 'Language' },
    systemPrompt:
      'You are a senior copywriter. Reply in English. Write strictly from the information the user gives. Do not invent names, numbers or dates that are not in it, and mark missing information as "TBD". Output the finished text directly, without pleasantries.',
    fillFirst: 'Please fill in first: {names}',
    nameSep: ', ',
    fieldTooLong: '"{label}" can have at most {n} characters',
    favTitle: '{name}: {text}'
  },
  editor: {
    navTitle: 'Fill in template',
    openFailedTitle: 'Could not open this template',
    notFound: 'Template not found. Go back to the list and pick again',
    back: 'Back',
    resetForm: 'Clear form',
    draftHint: '. What you fill in is saved as a draft automatically.',
    stop: 'Stop',
    generate: 'Generate',
    regenerate: 'Regenerate',
    resultTitle: 'Result',
    editHint: 'You can edit the text above, then copy or favorite it.',
    errTail: '. Tap "Regenerate" above to retry',
    copy: 'Copy',
    fav: 'Favorite',
    faved: 'Favorited',
    resetTitle: 'Clear form',
    resetBody: 'Everything you filled in is cleared. The generated result is not affected.',
    resetBtn: 'Clear',
    modelReplaced: 'The selected model is retired. Switched to {model}',
    stoppedNote: 'Stopped. The part below was already generated',
    degradedNote: 'Streaming is not supported here. The result came back in one piece',
    interrupted: 'Generation was interrupted: {msg} ({code}). What was generated is kept',
    genFailed: 'Generation failed. Please retry',
    nothingToCopy: 'Nothing to copy yet',
    favRemoved: 'Removed from favorites',
    favDone: 'Favorited',
    favFailed: 'Could not favorite'
  },
  tpl: {
    none: 'None',
    weekly: {
      name: 'Weekly report',
      desc: "Turn this week's work into a clear weekly report",
      f: {
        name: { label: 'Name', ph: 'e.g. Zhang San' },
        dept: { label: 'Department / role', ph: 'e.g. Admin, Example Co.' },
        done: {
          label: 'Done this week',
          ph: 'e.g. Organized the March attendance sheet; followed up with supplier Li Si'
        },
        plan: { label: 'Plan for next week', ph: 'e.g. Finish the equipment inventory; organize a safety training' },
        issue: { label: 'Issues and coordination needed', ph: 'e.g. A spare warehouse key is needed' },
        style: { label: 'Style' }
      },
      opts: { style: ['Concise', 'Detailed'] },
      prompt:
        'Please write a weekly work report in a {style} style.\nName: {name}\nDepartment/role: {dept}\nDone this week: {done}\nPlan for next week: {plan}\nIssues and coordination needed: {issue}\nRequirements: three parts, "Done this week, Plan for next week, Issues and coordination", as bullet points. Do not invent items I did not provide.'
    },
    notice: {
      name: 'Notice',
      desc: 'Draft a formal, clear internal notice',
      f: {
        title: { label: 'Subject', ph: 'e.g. Notice on the Qingming Festival holiday' },
        audience: { label: 'Audience', ph: 'e.g. All staff of Example Co.' },
        content: { label: 'Key points', ph: 'e.g. Holiday April 4 to 6, back to work on April 7' },
        time: { label: 'Time / deadline', ph: 'e.g. Before 18:00 on April 3' },
        issuer: { label: 'Issuing department', ph: 'e.g. Admin Department, Example Co.' }
      },
      opts: {},
      prompt:
        'Please draft a formal notice.\nSubject: {title}\nAudience: {audience}\nKey points: {content}\nTime requirement: {time}\nIssuing department: {issuer}\nRequirements: include title, body and sign-off, keep the tone formal and concise, and do not add specific numbers or dates I did not provide.'
    },
    email: {
      name: 'Email draft',
      desc: 'Draft a polite work email for the situation',
      f: {
        to: { label: 'Recipient', ph: 'e.g. Li Si (Marketing, Example Co.)' },
        subject: { label: 'Subject', ph: "e.g. Confirming the time of next week's product review" },
        points: {
          label: 'Points to make',
          ph: 'e.g. Confirm the review on Wednesday at 2 pm; read the attachment beforehand; reply by Monday if there is a conflict'
        },
        tone: { label: 'Tone' }
      },
      opts: { tone: ['Formal', 'Friendly', 'Brief'] },
      prompt:
        'Please draft a work email.\nRecipient: {to}\nSubject: {subject}\nPoints: {points}\nTone: {tone}\nRequirements: include a greeting, body, closing and signature, and do not add specific numbers or dates I did not provide.'
    },
    event: {
      name: 'Event plan',
      desc: 'Generate the outline and schedule of an event plan',
      f: {
        name: { label: 'Event name', ph: 'e.g. Example Co. spring customer appreciation event' },
        goal: { label: 'Goal', ph: 'e.g. Keep in touch with old customers and collect product feedback' },
        people: { label: 'Participants', ph: 'e.g. About 50 people, mostly old customers, Zhang San hosts' },
        extra: { label: 'Budget, timing or other limits', ph: 'e.g. Budget under 10,000, Saturday afternoon' }
      },
      opts: {},
      prompt:
        'Please write an event plan.\nEvent name: {name}\nGoal: {goal}\nParticipants: {people}\nLimits: {extra}\nRequirements: include goals, schedule, roles, a materials list, budget advice and a risk plan. Mark missing information as "TBC" and do not invent specific numbers.'
    },
    minutes: {
      name: 'Meeting minutes',
      desc: 'Turn loose notes into minutes and action items',
      f: {
        topic: { label: 'Meeting topic', ph: 'e.g. March operations meeting' },
        time: { label: 'Time / place', ph: 'e.g. March 5, 10:00, Example Co. meeting room' },
        people: { label: 'Attendees', ph: 'e.g. Zhang San, Li Si' },
        notes: {
          label: 'Notes (can be messy)',
          ph: 'e.g. Zhang San said stock is high; Li Si proposed a promotion next month; plan due Friday'
        }
      },
      opts: {},
      prompt:
        'Please turn the meeting notes below into meeting minutes.\nTopic: {topic}\nTime/place: {time}\nAttendees: {people}\nNotes: {notes}\nRequirements: use the parts "Overview, Discussion points, Decisions, Action items (owner and deadline)". Write "TBD" for any owner or deadline the notes do not mention, and do not invent anything.'
    },
    leave: {
      name: 'Leave request',
      desc: 'Generate a polite leave request',
      f: {
        name: { label: 'Name', ph: 'e.g. Zhang San' },
        kind: { label: 'Leave type' },
        range: { label: 'Leave dates', ph: 'e.g. March 10 to March 11, 2 days' },
        reason: { label: 'Reason', ph: 'e.g. A family matter to handle' },
        to: { label: 'Recipient', ph: 'e.g. HR, Example Co., Li Si' }
      },
      opts: { kind: ['Personal leave', 'Sick leave', 'Annual leave', 'Comp time'] },
      fb: { to: 'Department head' },
      prompt:
        'Please write a leave request.\nName: {name}\nLeave type: {kind}\nDates: {range}\nReason: {reason}\nRecipient: {to}\nRequirements: proper format, polite tone, and one sentence about handing over work. Do not write details I did not provide.'
    },
    summary: {
      name: 'Work summary',
      desc: 'A periodic summary with results and reflection',
      f: {
        period: { label: 'Period', ph: 'e.g. Q1 2026' },
        role: { label: 'Role', ph: 'e.g. Purchasing specialist, Example Co.' },
        result: { label: 'Main results', ph: 'e.g. Evaluated 12 suppliers; cut purchasing cost by 3%' },
        lack: { label: 'Gaps and reflection', ph: 'e.g. Contracts were not archived in time' },
        plan: { label: 'Next steps', ph: 'e.g. Build supplier profiles; streamline ordering' }
      },
      opts: {},
      prompt:
        'Please write a work summary for me.\nPeriod: {period}\nRole: {role}\nMain results: {result}\nGaps and reflection: {lack}\nNext steps: {plan}\nRequirements: use the parts "Review, Main results, Gaps and reflection, Next steps". Keep the language practical and only use the numbers I gave.'
    },
    moments: {
      name: 'Social media post',
      desc: 'Write a post for an event, a new product or daily life',
      f: {
        topic: { label: 'Topic', ph: 'e.g. Example Co. anniversary, 20% off everything' },
        tone: { label: 'Tone' },
        size: { label: 'Length' },
        words: { label: 'Keywords to include', ph: 'e.g. Thank you, three days only' }
      },
      opts: {
        tone: ['Relaxed', 'Literary', 'Business', 'Humorous'],
        size: ['Short (under 50 words)', 'Medium (about 100 words)', 'Long (about 200 words)']
      },
      prompt:
        'Please write 3 different social media posts.\nTopic: {topic}\nTone: {tone}\nLength: {size}\nKeywords: {words}\nRequirements: give each post a different style, use a few emojis where they fit, do not exaggerate, and avoid absolute claims such as "best" or "number one".'
    },
    ptitle: {
      name: 'Product title',
      desc: 'Generate several product titles in the style of a platform',
      f: {
        product: { label: 'Product name', ph: 'e.g. Example Co. insulated bottle 500 ml' },
        feature: { label: 'Selling points', ph: 'e.g. 316 stainless steel; keeps heat for 12 hours; leak-proof' },
        platform: { label: 'Platform' },
        crowd: { label: 'Target audience', ph: 'e.g. Office workers, students' }
      },
      opts: { platform: ['Taobao', 'Pinduoduo', 'JD.com', 'Xiaohongshu', 'Douyin'] },
      prompt:
        'Please write 8 titles for the product.\nProduct: {product}\nSelling points: {feature}\nPlatform: {platform}\nTarget audience: {crowd}\nRequirements: follow the title style and length habits of that platform, stress the selling points, avoid banned words and absolute claims, and only use the selling points I provided.'
    },
    video: {
      name: 'Short video script',
      desc: 'A short video script with shots',
      f: {
        topic: { label: 'Video topic', ph: 'e.g. A visit to the new Example Co. store' },
        time: { label: 'Length' },
        point: { label: 'What to stress', ph: 'e.g. Clean space; manager Zhang San greets guests; opening offers' },
        audience: { label: 'Target viewers', ph: 'e.g. Office workers nearby' }
      },
      opts: { time: ['15 seconds', '30 seconds', '60 seconds'] },
      prompt:
        'Please write a short video script.\nTopic: {topic}\nLength: {time}\nStress: {point}\nViewers: {audience}\nRequirements: list it as a table with "Shot number, Visual, Voice-over/subtitle, Duration". Put a hook in the first 3 seconds and end with a call to action.'
    },
    translate: {
      name: 'Chinese-English translation',
      desc: 'Translate between Chinese and English and keep the tone',
      f: {
        text: {
          label: 'Text to translate',
          ph: 'e.g. Thank you for your email. Li Si will reply within two working days.'
        },
        dir: { label: 'Direction' },
        scene: { label: 'Use case', ph: 'e.g. Business email' }
      },
      opts: { dir: ['Auto-detect', 'Chinese to English', 'English to Chinese'] },
      prompt:
        'Please translate the following, direction: {dir} (with auto-detect, translate Chinese into English and any other language into Chinese).\nUse case: {scene}\nText:\n{text}\nRequirements: keep the tone and format of the original and output only the translation. Explain ambiguous words in one line in parentheses at the end.'
    },
    polish: {
      name: 'Text polishing',
      desc: 'Make text smoother, more formal or more concise',
      f: {
        text: {
          label: 'Original text',
          ph: 'e.g. Our company is running an event soon, everyone come join, there are lots of prizes.'
        },
        goal: { label: 'Polish direction' },
        keep: { label: 'What to keep', ph: 'e.g. The event name "Example Co. Open Day"' }
      },
      opts: { goal: ['Smoother', 'More formal', 'More concise', 'More vivid'] },
      prompt:
        'Please polish the following text, direction: {goal}.\nKeep: {keep}\nOriginal:\n{text}\nRequirements: keep the meaning and add no facts that are not in the original. Give the full polished text first, then 2 to 3 lines on what mainly changed.'
    }
  }
};
