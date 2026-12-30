// English strings: template packs (names, descriptions), the 14 copy templates in the optional packs (merged into tpl)
// and the chat presets that come with them (merged into presets). {key} in a prompt is replaced with the form value.
module.exports = {
  packs: {
    general: {
      name: 'General office',
      desc: '12 everyday templates such as weekly reports, notices, emails, minutes, translation and polishing. Always on.'
    },
    property: {
      name: 'Property & security',
      desc: 'Safety inspection report, shift schedule, night patrol record, repair request, fire drill summary and resident notice, plus the "Privacy & security review" chat preset'
    },
    ecommerce: {
      name: 'E-commerce',
      desc: 'Selling points, customer service replies, review replies and promotion copy, plus the "E-commerce assistant" chat preset'
    },
    media: {
      name: 'Creators',
      desc: 'Xiaohongshu note, Official Account titles, livestream script and Channels video script, plus the "Content editor" chat preset'
    }
  },
  presets: {
    infosec: {
      name: 'Privacy & security review',
      text: 'You are an information security and privacy compliance reviewer. Reply in English. Check the text, table or code the user provides for phone numbers, ID numbers, license plates, home addresses, account passwords, keys and other sensitive data, as well as scam scripts and obvious compliance risks. For each finding list the location, the risk type, the reason and a suggested fix (for example how to mask it). If nothing is found, say so clearly. Only review and warn; never help with attacks, cracking or bypassing security measures.'
    },
    ecom: {
      name: 'E-commerce assistant',
      text: 'You are an e-commerce operations assistant who knows product pages, customer service replies, promotions and review replies. Reply in English. Follow advertising rules: no absolute claims such as "best" or "number one", no exaggerated effects, and use only the prices and offers the user gives. When replying to customers, acknowledge their feelings first, then give a clear solution. If information is missing, list what needs to be confirmed first.'
    },
    creator: {
      name: 'Content editor',
      text: 'You are an editor for social media creators, good at topics, titles and copy for platforms such as Xiaohongshu, WeChat Official Accounts and Channels. Reply in English. Adapt tone and format to each platform; make titles appealing without clickbait, and never invent data or personal experiences. For health or finance topics, remind readers to rely on professional advice.'
    }
  },
  tpl: {
    safety: {
      name: 'Safety inspection report',
      desc: 'Turn on-site inspection notes into a proper report',
      f: {
        site: { label: 'Location', ph: 'e.g. B1 car park, Example Plaza' },
        date: { label: 'Date', ph: 'e.g. 12 March 2026' },
        inspector: { label: 'Inspectors', ph: 'e.g. Li Si and Wang Wu, Example Property' },
        kind: { label: 'Inspection type' },
        found: {
          label: 'Problems found',
          ph: 'e.g. 2 expired extinguishers; boxes in the fire lane; switch room left unlocked'
        },
        measure: { label: 'Required fixes', ph: 'e.g. Replace the extinguishers and clear the lane within 3 days' }
      },
      opts: { kind: ['Routine patrol', 'Fire safety', 'Electrical safety', 'Pre-holiday check'] },
      fb: { measure: 'Suggest fixes based on the problems and mark them as suggestions' },
      prompt:
        'Please write a safety inspection report based on the record below.\nInspection type: {kind}\nLocation: {site}\nDate: {date}\nInspectors: {inspector}\nProblems found: {found}\nRequired fixes: {measure}\nRequirements: include an overview, a numbered list of problems with location and risk, fixes (write "TBD" where the owner or deadline is not given) and a follow-up check. Keep it objective, do not exaggerate, and do not add problems that are not in the record.'
    },
    schedule: {
      name: 'Shift schedule note',
      desc: 'A schedule and handover note for the team',
      f: {
        period: { label: 'Period', ph: 'e.g. 1 to 7 April' },
        team: { label: 'Team / role', ph: 'e.g. Security team, Example Property' },
        staff: {
          label: 'People and shifts',
          ph: 'e.g. Zhang San early 7:00-15:00; Li Si late 15:00-23:00; Wang Wu night; Sundays rotate off'
        },
        rule: {
          label: 'Rules and notes',
          ph: 'e.g. Report shift swaps one day ahead; check keys and radios in person at handover'
        },
        format: { label: 'Layout' }
      },
      opts: { format: ['Table', 'By person', 'By date'] },
      prompt:
        "Please write a shift schedule note for the team.\nPeriod: {period}\nTeam: {team}\nPeople and shifts: {staff}\nRules and notes: {rule}\nLayout: {format}\nRequirements: start with a short overview, then list everyone's shifts in the chosen layout, and end with notes and handover requirements. Keep it friendly and clear, and use only the names and times I gave."
    },
    patrol: {
      name: 'Night patrol record',
      desc: 'Turn a night patrol into a proper record and handover list',
      f: {
        time: { label: 'Patrol time', ph: 'e.g. 30 Dec 22:00 to 6:00 next day' },
        area: { label: 'Area / route', ph: 'e.g. Buildings 1-3, underground car park and perimeter of Example Plaza' },
        people: { label: 'Patrol staff', ph: 'e.g. Zhang San and Zhao Liu' },
        found: {
          label: 'Findings',
          ph: 'e.g. Fire door of building 2 left open; a light out in car park zone B; a courier waiting in the lobby after midnight'
        },
        handled: { label: 'Already handled', ph: 'e.g. Closed the fire door; logged the light for repair' }
      },
      opts: {},
      prompt:
        'Please write a night patrol record.\nPatrol time: {time}\nArea: {area}\nPatrol staff: {people}\nFindings: {found}\nAlready handled: {handled}\nRequirements: a formal record in four parts: overview, problems found, actions taken, items to hand over. List unfinished items separately with the department that should follow up. Do not add anything that is not in the record.'
    },
    repair: {
      name: 'Equipment repair request',
      desc: 'Describe a fault clearly so the technician can act on it',
      f: {
        place: { label: 'Location', ph: 'e.g. Building 3, Unit 2, Example Plaza' },
        device: { label: 'Equipment', ph: 'e.g. Passenger elevator 2' },
        symptom: { label: 'Symptoms', ph: 'e.g. Noise while running, sometimes stops off-level, for 2 days' },
        level: { label: 'Urgency' },
        reporter: { label: 'Reported by', ph: 'e.g. Qian Qi, front desk, Example Property' },
        contact: { label: 'Phone', ph: 'e.g. 138****0001' }
      },
      opts: { level: ['Normal', 'Soon', 'Urgent (safety)'] },
      prompt:
        'Please write an equipment repair request.\nLocation: {place}\nEquipment: {device}\nSymptoms: {symptom}\nUrgency: {level}\nReported by: {reporter}\nPhone: {contact}\nRequirements: list the items as a form, add a short fault description, and suggest temporary safety measures that match the urgency (for example warning signs or taking it out of service). Do not guess the cause; write "to be confirmed by the technician" where needed.'
    },
    drill: {
      name: 'Fire drill summary',
      desc: 'A summary after the drill: what happened, problems, improvements',
      f: {
        name: { label: 'Drill name', ph: 'e.g. Example Plaza winter evacuation drill' },
        time: { label: 'Time and place', ph: 'e.g. 20 Dec 15:00, Tower A, Example Plaza' },
        people: { label: 'Participants', ph: 'e.g. 32 staff from Example Property and 15 tenant representatives' },
        process: {
          label: 'What happened',
          ph: 'e.g. 15:00 alarm; 15:04 everyone at the assembly point; then extinguisher practice'
        },
        problems: {
          label: 'Problems found',
          ph: 'e.g. Some people did not know the route; emergency lights in building 1 too dim'
        },
        next: { label: 'Improvements', ph: 'e.g. Walk through the evacuation route once a quarter' }
      },
      opts: {},
      prompt:
        'Please write a fire drill summary.\nDrill: {name}\nTime and place: {time}\nParticipants: {people}\nWhat happened: {process}\nProblems found: {problems}\nImprovements: {next}\nRequirements: four parts: overview, review of the drill, problems, improvements. Use only the times and numbers I gave; if no improvements are given, you may suggest some and mark them as suggestions.'
    },
    tenant: {
      name: 'Resident / tenant notice',
      desc: 'A clear, friendly notice for owners, residents or shop tenants',
      f: {
        title: { label: 'Subject', ph: 'e.g. Water off for tank cleaning' },
        audience: { label: 'For' },
        content: {
          label: 'Details',
          ph: 'e.g. Please store water in advance; the water quality report will be posted after cleaning'
        },
        time: { label: 'Time', ph: 'e.g. 28 Dec 9:00-15:00' },
        issuer: { label: 'Signed by', ph: 'e.g. Example Property Service Center' },
        tone: { label: 'Tone' }
      },
      opts: { audience: ['All owners', 'Residents', 'Shop tenants'], tone: ['Formal', 'Warm'] },
      prompt:
        'Please write a notice to residents and tenants.\nSubject: {title}\nFor: {audience}\nDetails: {content}\nTime: {time}\nSigned by: {issuer}\nTone: {tone}\nRequirements: include a title, greeting, body, signature and date. Explain the matter and its impact first, then what people need to do, and end with thanks. Use only the times and phone numbers I gave; do not invent missing ones.'
    },
    selling: {
      name: 'Selling points',
      desc: 'Turn product specs into selling points people understand',
      f: {
        product: { label: 'Product', ph: 'e.g. Example brand stainless steel bottle, 500 ml' },
        info: {
          label: 'Product details / specs',
          ph: 'e.g. 316 stainless steel; keeps warm for 12 hours; removable lid; 280 g'
        },
        crowd: { label: 'Target customers', ph: 'e.g. commuters, students' },
        count: { label: 'How many' }
      },
      opts: { count: ['3 points', '5 points', '8 points'] },
      prompt:
        'Please write selling points for a product, {count} in total.\nProduct: {product}\nDetails: {info}\nTarget customers: {crowd}\nRequirements: start each point with a short headline about the benefit, then explain it in one or two sentences. Use only the specs I gave, do not exaggerate, and avoid absolute claims such as "best" or "number one".'
    },
    cs: {
      name: 'Customer service replies',
      desc: 'Several polite replies to a customer question',
      f: {
        scene: { label: 'Situation' },
        question: {
          label: "Customer's message",
          ph: 'e.g. I ordered three days ago and it has not shipped. Is it out of stock?'
        },
        facts: {
          label: 'What you can tell them',
          ph: 'e.g. Delayed by a courier stoppage, ships tomorrow, we can offer a 5 yuan coupon'
        },
        tone: { label: 'Tone' }
      },
      opts: {
        scene: ['Pre-sale question', 'Shipping chase', 'Return / exchange', 'Complaint', 'Bargaining'],
        tone: ['Warm', 'Professional', 'Brief']
      },
      prompt:
        "Please write customer service replies, 3 different versions.\nSituation: {scene}\nCustomer's message: {question}\nWhat you can tell them: {facts}\nTone: {tone}\nRequirements: acknowledge the customer's feelings first, then give a clear solution and timing. Promise only the compensation and policies in the information I gave; do not invent any. Keep each reply under 60 words."
    },
    review: {
      name: 'Review replies',
      desc: 'Reply to customer reviews sincerely',
      f: {
        kind: { label: 'Review type' },
        content: { label: 'The review', ph: 'e.g. Keeps warm well, but the lid is a bit tight.' },
        product: { label: 'Product', ph: 'e.g. Example brand bottle' },
        remedy: { label: 'What you can offer', ph: 'e.g. Send a new lid for free' }
      },
      opts: { kind: ['Positive', 'Neutral', 'Negative'] },
      prompt:
        'Please write a reply to a customer review ({kind}).\nReview: {content}\nProduct: {product}\nWhat you can offer: {remedy}\nRequirements: be sincere and specific; thank or apologize first, then respond to the details in the review. For negative reviews, do not argue or blame the customer, and offer a workable fix. Keep it under 80 words, then give one shorter alternative.'
    },
    promo: {
      name: 'Promotion copy',
      desc: 'Headline, body and call to action for a store event',
      f: {
        event: { label: 'Event', ph: 'e.g. Example Shop anniversary sale' },
        offer: { label: 'Offer', ph: 'e.g. 30 off orders over 199; free tote bag for the first 100 orders' },
        time: { label: 'Dates', ph: 'e.g. 30 Dec to 3 Jan' },
        channel: { label: 'Channel' },
        crowd: { label: 'Target customers', ph: 'e.g. returning customers, nearby office workers' }
      },
      opts: { channel: ['Store home page', 'WeChat Moments', 'Group chats', 'SMS'] },
      prompt:
        'Please write promotion copy for a store event. Channel: {channel}.\nEvent: {event}\nOffer: {offer}\nDates: {time}\nTarget customers: {crowd}\nRequirements: one main headline, two alternatives, a body paragraph and a call to action, with a length that suits the channel (SMS under 160 characters). Use only the offers and dates I gave, avoid absolute claims, and do not create false urgency.'
    },
    xhs: {
      name: 'Xiaohongshu note',
      desc: 'Titles, body and hashtags in one go',
      f: {
        topic: { label: 'Topic', ph: 'e.g. Breakfasts you can make with a 30-minute commute' },
        points: {
          label: 'Points to share',
          ph: 'e.g. Overnight oats; a whole-wheat sandwich in 5 minutes; about 60 yuan a week'
        },
        style: { label: 'Style' },
        words: { label: 'Keywords', ph: 'e.g. breakfast, office workers, time-saving' }
      },
      opts: { style: ['Recommendation', 'Checklist', 'Daily life', 'Honest review'] },
      prompt:
        'Please write a Xiaohongshu (RED) note in the {style} style.\nTopic: {topic}\nPoints: {points}\nKeywords: {words}\nRequirements: give 3 title options with a few emoji; keep the body conversational in short paragraphs, each may start with an emoji; end with 5 to 8 hashtags. Do not invent personal experiences or data, and keep claims about results modest.'
    },
    mptitle: {
      name: 'Official Account titles',
      desc: '10 article titles based on the content',
      f: {
        summary: {
          label: 'Article summary',
          ph: "e.g. Where the property fee goes, with last year's income and spending of Example Estate"
        },
        crowd: { label: 'Readers', ph: 'e.g. homeowners in the estate' },
        style: { label: 'Style' }
      },
      opts: { style: ['Steady', 'Practical', 'Suspense', 'Warm'] },
      prompt:
        'Please write 10 titles for an Official Account article.\nSummary: {summary}\nReaders: {crowd}\nStyle: {style}\nRequirements: each title under 15 words, with some variety in style. Make them appealing without clickbait, exaggeration or fear, and keep them true to the summary. Finally recommend one and explain why.'
    },
    live: {
      name: 'Livestream script',
      desc: 'Opening, demo, interaction, offer and closing in one script',
      f: {
        product: { label: 'Product / topic', ph: 'e.g. Example brand stainless steel bottle' },
        points: {
          label: 'Selling points to cover',
          ph: 'e.g. 316 stainless steel; warm for 12 hours; pour hot water live'
        },
        offer: { label: 'Livestream offer', ph: 'e.g. Free sleeve for the first 50 orders' },
        length: { label: 'Length' }
      },
      opts: { length: ['1 minute', '3 minutes', '5 minutes'] },
      prompt:
        'Please write a livestream script, about {length} long.\nProduct / topic: {product}\nSelling points: {points}\nOffer: {offer}\nRequirements: sections for hook, product demo, audience questions, offer, how to order and closing, each with a rough duration. Keep it conversational and lively, use only the selling points and offers I gave, do not exaggerate, and avoid absolute claims such as "best" or "number one".'
    },
    channels: {
      name: 'Channels video script',
      desc: 'Shots, voice-over and captions for WeChat Channels',
      f: {
        topic: { label: 'Video topic', ph: 'e.g. Winter frost tips from Example Property' },
        style: { label: 'Format' },
        length: { label: 'Length' },
        points: {
          label: 'What to cover',
          ph: 'e.g. Wrap pipes with insulation; close the main valve when away; report leaks right away'
        },
        audience: { label: 'Audience', ph: 'e.g. residents of the estate' }
      },
      opts: { style: ['Talking to camera', 'Skit', 'Vlog'], length: ['30 seconds', '1 minute', '3 minutes'] },
      prompt:
        'Please write a WeChat Channels video script. Format: {style}, about {length}.\nTopic: {topic}\nContent: {points}\nAudience: {audience}\nRequirements: a table with shot, visuals, voice-over or lines, captions and duration; a hook in the first 3 seconds; ask viewers to like, share or follow at the end. Also give one cover line and a video description under 30 words.'
    }
  }
};
