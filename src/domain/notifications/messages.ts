/**
 * Nyvessa local notification message pool.
 *
 * Exactly 100 UNIQUE messages across English, Hindi and Hinglish.
 * Tone: funny, clever, engaging, financially useful. Never cringe,
 * never shame-based. All local — no cloud service involved.
 *
 * Categories: spending | saving | budget | balance | bills | logging | reflection | encouragement
 */

export type NotificationLang = 'en' | 'hi' | 'hinglish';
export type NotificationCategory =
  | 'spending'
  | 'saving'
  | 'budget'
  | 'balance'
  | 'bills'
  | 'logging'
  | 'reflection'
  | 'encouragement';

export interface NotificationMessage {
  id: string;
  lang: NotificationLang;
  category: NotificationCategory;
  title: string;
  body: string;
}

export const NOTIFICATION_MESSAGES: NotificationMessage[] = [
  // ---------------- ENGLISH (40) ----------------
  { id: 'en-spend-01', lang: 'en', category: 'spending', title: 'Wallet check-in', body: 'Small leaks sink big budgets. Glance at this week’s spending?' },
  { id: 'en-spend-02', lang: 'en', category: 'spending', title: 'Food delivery audit', body: 'Your cravings have a pattern. Peek at where the food money went.' },
  { id: 'en-spend-03', lang: 'en', category: 'spending', title: 'Weekend meter', body: 'Weekends spend 2x faster. Set a soft limit before Saturday does it for you.' },
  { id: 'en-spend-04', lang: 'en', category: 'spending', title: 'Top category alert', body: 'One category is hogging your month. Open Insights to meet the culprit.' },
  { id: 'en-spend-05', lang: 'en', category: 'spending', title: 'Impulse radar', body: 'That “just one more” purchase adds up. Review today’s expenses?' },
  { id: 'en-spend-06', lang: 'en', category: 'spending', title: 'Mid-month pulse', body: 'Half the month is gone. Is your spending half done too?' },
  { id: 'en-save-01', lang: 'en', category: 'saving', title: 'Pay yourself first', body: 'Move a little to savings before the day spends it for you.' },
  { id: 'en-save-02', lang: 'en', category: 'saving', title: 'Round-up thinking', body: 'Skipped one coffee? That’s a tiny win. Log it as savings.' },
  { id: 'en-save-03', lang: 'en', category: 'saving', title: 'Future-you says hi', body: 'Future-you will thank present-you for every rupee parked aside.' },
  { id: 'en-save-04', lang: 'en', category: 'saving', title: 'Emergency fund nudge', body: 'Even ₹500 a month builds a cushion. How’s yours looking?' },
  { id: 'en-save-05', lang: 'en', category: 'saving', title: 'Sale-season shield', body: 'Sales are designed to feel urgent. Sleep on big carts tonight.' },
  { id: 'en-save-06', lang: 'en', category: 'saving', title: 'No-spend streak', body: 'Try a no-spend day this week. Your balance will notice.' },
  { id: 'en-budget-01', lang: 'en', category: 'budget', title: 'Budget halftime', body: 'Check your budget progress — adjustments now beat regrets later.' },
  { id: 'en-budget-02', lang: 'en', category: 'budget', title: 'Envelope review', body: 'Which budget envelope is thinnest? Give it a quick look.' },
  { id: 'en-budget-03', lang: 'en', category: 'budget', title: 'New month, new map', body: 'A fresh month deserves a fresh budget. Set yours in a minute.' },
  { id: 'en-budget-04', lang: 'en', category: 'budget', title: '80% rule', body: 'Spent 80% of a budget early? Time to coast, not sprint.' },
  { id: 'en-budget-05', lang: 'en', category: 'budget', title: 'Budget vs reality', body: 'Compare plan vs actuals. The gap is where the insight lives.' },
  { id: 'en-balance-01', lang: 'en', category: 'balance', title: 'Balance moment', body: 'Know your number today. Open Nyvessa for a 5-second check.' },
  { id: 'en-balance-02', lang: 'en', category: 'balance', title: 'Account roll-call', body: 'When did you last reconcile all accounts? Quick review inside.' },
  { id: 'en-balance-03', lang: 'en', category: 'balance', title: 'Low-balance radar', body: 'Running lean anywhere? A quick balance scan avoids surprises.' },
  { id: 'en-balance-04', lang: 'en', category: 'balance', title: 'Net-worth peek', body: 'Assets minus liabilities — the one number that matters most.' },
  { id: 'en-bills-01', lang: 'en', category: 'bills', title: 'Bill patrol', body: 'Any bill due this week? A 2-minute check beats a late fee.' },
  { id: 'en-bills-02', lang: 'en', category: 'bills', title: 'Subscription sweep', body: 'Streaming, apps, trials — anything you forgot you pay for?' },
  { id: 'en-bills-03', lang: 'en', category: 'bills', title: 'Rent & EMI radar', body: 'Big fixed outflows coming? Make sure they’re covered.' },
  { id: 'en-bills-04', lang: 'en', category: 'bills', title: 'Credit card watch', body: 'Card due date creeping up? Paying early saves interest.' },
  { id: 'en-bills-05', lang: 'en', category: 'bills', title: 'Annual bill scan', body: 'Insurance, domains, memberships — the yearly ones love to ambush.' },
  { id: 'en-log-01', lang: 'en', category: 'logging', title: 'Log it quick', body: 'Spent something today? 10 seconds now saves detective work later.' },
  { id: 'en-log-02', lang: 'en', category: 'logging', title: 'Receipt pile', body: 'Got an unscanned receipt? Snap it before the ink fades.' },
  { id: 'en-log-03', lang: 'en', category: 'logging', title: 'UPI trail', body: 'Share any payment text into Nyvessa — parsing takes seconds.' },
  { id: 'en-log-04', lang: 'en', category: 'logging', title: 'Cash counts too', body: 'Cash spends vanish from memory first. Log them while fresh.' },
  { id: 'en-log-05', lang: 'en', category: 'logging', title: 'Streak keeper', body: 'Daily logging streaks build the clearest money picture.' },
  { id: 'en-reflect-01', lang: 'en', category: 'reflection', title: 'Money minute', body: 'One minute: what was your smartest spend this week?' },
  { id: 'en-reflect-02', lang: 'en', category: 'reflection', title: 'Regret scan', body: 'Any purchase you’d undo? Noting it trains better instincts.' },
  { id: 'en-reflect-03', lang: 'en', category: 'reflection', title: 'Goal check', body: 'Are today’s spends moving you toward your big goal?' },
  { id: 'en-reflect-04', lang: 'en', category: 'reflection', title: 'Month in review', body: 'The month’s story is in your transactions. Read a chapter.' },
  { id: 'en-cheer-01', lang: 'en', category: 'encouragement', title: 'Steady wins', body: 'Boring consistency beats brilliant budgeting. Keep going.' },
  { id: 'en-cheer-02', lang: 'en', category: 'encouragement', title: 'You’re tracking!', body: 'Just opening this app puts you ahead of most people.' },
  { id: 'en-cheer-03', lang: 'en', category: 'encouragement', title: 'Progress, not perfect', body: 'Nobody budgets perfectly. Showing up is the whole game.' },
  { id: 'en-cheer-04', lang: 'en', category: 'encouragement', title: 'Compounding calm', body: 'Calm money habits compound like interest. Nice work.' },
  { id: 'en-cheer-05', lang: 'en', category: 'encouragement', title: 'Captain of coins', body: 'Your ledger is tidy because of you. Take a bow.' },

  // ---------------- HINGLISH (32) ----------------
  { id: 'hg-spend-01', lang: 'hinglish', category: 'spending', title: 'Kharcha check', body: 'Chhote kharche bada budget bigaad dete hain. Week ka glance le lo?' },
  { id: 'hg-spend-02', lang: 'hinglish', category: 'spending', title: 'Food delivery hisaab', body: 'Cravings ka pattern hota hai. Food spend ek baar dekh lo.' },
  { id: 'hg-spend-03', lang: 'hinglish', category: 'spending', title: 'Weekend alert', body: 'Weekend pe kharcha double speed se hota hai. Pehle se limit set kar lo.' },
  { id: 'hg-spend-04', lang: 'hinglish', category: 'spending', title: 'Top category', body: 'Ek category poora month kha rahi hai. Insights mein milo culprit se.' },
  { id: 'hg-spend-05', lang: 'hinglish', category: 'spending', title: 'Impulse radar', body: '“Bas ek aur” wali shopping heavy padti hai. Aaj ka kharcha review karo?' },
  { id: 'hg-save-01', lang: 'hinglish', category: 'saving', title: 'Pehle saving', body: 'Din kharch kare usse pehle thoda savings side mein daal do.' },
  { id: 'hg-save-02', lang: 'hinglish', category: 'saving', title: 'Chai saving', body: 'Ek cutting skip? Chhoti jeet bhi jeet hai. Savings mein log karo.' },
  { id: 'hg-save-03', lang: 'hinglish', category: 'saving', title: 'Future-you', body: 'Future-you aaj ke har bachaye rupaye ke liye thank you bolega.' },
  { id: 'hg-save-04', lang: 'hinglish', category: 'saving', title: 'Emergency fund', body: '₹500 mahina bhi cushion banata hai. Tumhara fund kaisa hai?' },
  { id: 'hg-budget-01', lang: 'hinglish', category: 'budget', title: 'Budget halftime', body: 'Budget progress check kar lo — abhi adjust karna baad ke regret se better hai.' },
  { id: 'hg-budget-02', lang: 'hinglish', category: 'budget', title: 'Naya mahina', body: 'Naye mahine ka naya budget. Ek minute mein set ho jayega.' },
  { id: 'hg-budget-03', lang: 'hinglish', category: 'budget', title: '80% rule', body: 'Budget 80% jaldi khatam? Ab sprint nahi, coast karo.' },
  { id: 'hg-budget-04', lang: 'hinglish', category: 'budget', title: 'Plan vs actual', body: 'Plan aur actual compare karo — gap mein hi insight chhupa hai.' },
  { id: 'hg-balance-01', lang: 'hinglish', category: 'balance', title: 'Balance moment', body: 'Aaj ka number pata hai? 5-second check ke liye Nyvessa kholo.' },
  { id: 'hg-balance-02', lang: 'hinglish', category: 'balance', title: 'Account roll-call', body: 'Saare accounts last kab reconcile kiye the? Quick review banta hai.' },
  { id: 'hg-balance-03', lang: 'hinglish', category: 'balance', title: 'Low-balance radar', body: 'Kahin balance lean chal raha hai? Quick scan se surprise avoid karo.' },
  { id: 'hg-bills-01', lang: 'hinglish', category: 'bills', title: 'Bill patrol', body: 'Is week koi bill due hai? 2-minute check late fee se sasta hai.' },
  { id: 'hg-bills-02', lang: 'hinglish', category: 'bills', title: 'Subscription sweep', body: 'OTT, apps, trials — kuch aisa jo bhool gaye ho pay karna?' },
  { id: 'hg-bills-03', lang: 'hinglish', category: 'bills', title: 'Rent aur EMI', body: 'Bade fixed kharche aa rahe hain? Cover hai na, confirm kar lo.' },
  { id: 'hg-bills-04', lang: 'hinglish', category: 'bills', title: 'Credit card watch', body: 'Card due date nazdeek? Jaldi pay karna interest bachata hai.' },
  { id: 'hg-log-01', lang: 'hinglish', category: 'logging', title: 'Quick log', body: 'Aaj kuch kharch kiya? Abhi 10 second, baad mein detective work bachega.' },
  { id: 'hg-log-02', lang: 'hinglish', category: 'logging', title: 'Receipt pile', body: 'Koi receipt scan karna reh gaya? Ink fade hone se pehle snap kar lo.' },
  { id: 'hg-log-03', lang: 'hinglish', category: 'logging', title: 'UPI trail', body: 'Koi bhi payment text Nyvessa mein share karo — parsing seconds mein.' },
  { id: 'hg-log-04', lang: 'hinglish', category: 'logging', title: 'Cash bhi count', body: 'Cash kharcha sabse pehle bhoolta hai. Fresh hai tabhi log karo.' },
  { id: 'hg-reflect-01', lang: 'hinglish', category: 'reflection', title: 'Money minute', body: 'Ek minute: is week ki sabse smart spending kaunsi thi?' },
  { id: 'hg-reflect-02', lang: 'hinglish', category: 'reflection', title: 'Goal check', body: 'Aaj ke kharche tumhe bade goal ke paas le ja rahe hain?' },
  { id: 'hg-reflect-03', lang: 'hinglish', category: 'reflection', title: 'Month review', body: 'Mahine ki kahani transactions mein hai. Ek chapter padh lo.' },
  { id: 'hg-reflect-04', lang: 'hinglish', category: 'reflection', title: 'Regret scan', body: 'Koi purchase jo undo karna chahoge? Note karna instincts sharp karta hai.' },
  { id: 'hg-cheer-01', lang: 'hinglish', category: 'encouragement', title: 'Steady wins', body: 'Boring consistency brilliant budgeting ko harati hai. Lage raho.' },
  { id: 'hg-cheer-02', lang: 'hinglish', category: 'encouragement', title: 'Track kar rahe ho!', body: 'Sirf app kholna hi tumhe sabse aage rakhta hai.' },
  { id: 'hg-cheer-03', lang: 'hinglish', category: 'encouragement', title: 'Progress matters', body: 'Perfect budget koi nahi banata. Show up karna hi game hai.' },
  { id: 'hg-cheer-04', lang: 'hinglish', category: 'encouragement', title: 'Shabaash', body: 'Tumhara hisaab saaf hai kyunki tum consistent ho. Shabash!' },

  // ---------------- HINDI (28) ----------------
  { id: 'hi-spend-01', lang: 'hi', category: 'spending', title: 'खर्च समीक्षा', body: 'छोटे खर्च बड़ा बजट बिगाड़ देते हैं। इस सप्ताह पर एक नज़र डालें?' },
  { id: 'hi-spend-02', lang: 'hi', category: 'spending', title: 'खाने का हिसाब', body: 'क्रेविंग का भी पैटर्न होता है। खाने-पीने का खर्च देख लीजिए।' },
  { id: 'hi-spend-03', lang: 'hi', category: 'spending', title: 'वीकेंड चेतावनी', body: 'वीकेंड पर खर्च दोगुनी रफ्तार से होता है। पहले से सीमा तय करें।' },
  { id: 'hi-spend-04', lang: 'hi', category: 'spending', title: 'महीने का हाल', body: 'आधा महीना बीत गया। क्या खर्च भी आधा ही हुआ है?' },
  { id: 'hi-save-01', lang: 'hi', category: 'saving', title: 'पहले बचत', body: 'दिन खर्च करे, उससे पहले थोड़ी बचत अलग रख दीजिए।' },
  { id: 'hi-save-02', lang: 'hi', category: 'saving', title: 'छोटी जीत', body: 'एक चाय छोड़ी? छोटी जीत भी जीत है। बचत में दर्ज करें।' },
  { id: 'hi-save-03', lang: 'hi', category: 'saving', title: 'भविष्य की तैयारी', body: 'भविष्य के आप आज के हर बचाए रुपये के लिए आभारी होंगे।' },
  { id: 'hi-save-04', lang: 'hi', category: 'saving', title: 'आपात निधि', body: 'महीने के ₹500 भी सुरक्षा कवच बनाते हैं। आपकी निधि कैसी है?' },
  { id: 'hi-budget-01', lang: 'hi', category: 'budget', title: 'बजट पड़ताल', body: 'बजट की प्रगति देख लीजिए — अभी सुधार बाद के पछतावे से बेहतर है।' },
  { id: 'hi-budget-02', lang: 'hi', category: 'budget', title: 'नया महीना', body: 'नए महीने का नया बजट। एक मिनट में तैयार हो जाएगा।' },
  { id: 'hi-budget-03', lang: 'hi', category: 'budget', title: 'योजना बनाम हकीकत', body: 'योजना और वास्तविक खर्च की तुलना करें — अंतर में ही सीख छिपी है।' },
  { id: 'hi-budget-04', lang: 'hi', category: 'budget', title: '80% नियम', body: 'बजट 80% जल्दी खत्म? अब दौड़ नहीं, संतुलन रखिए।' },
  { id: 'hi-balance-01', lang: 'hi', category: 'balance', title: 'बैलेंस क्षण', body: 'आज का आंकड़ा मालूम है? 5 सेकंड की जांच के लिए न्यवेसा खोलें।' },
  { id: 'hi-balance-02', lang: 'hi', category: 'balance', title: 'खाता समीक्षा', body: 'सभी खाते कब मिलाए थे? एक त्वरित समीक्षा बनती है।' },
  { id: 'hi-balance-03', lang: 'hi', category: 'balance', title: 'कम बैलेंस रडार', body: 'कहीं बैलेंस कम तो नहीं चल रहा? त्वरित जांच से परेशानी टलेगी।' },
  { id: 'hi-bills-01', lang: 'hi', category: 'bills', title: 'बिल गश्त', body: 'इस सप्ताह कोई बिल बकाया है? 2 मिनट की जांच विलंब शुल्क से सस्ती है।' },
  { id: 'hi-bills-02', lang: 'hi', category: 'bills', title: 'सब्सक्रिप्शन जांच', body: 'ओटीटी, ऐप्स, ट्रायल — कुछ ऐसा जिसकी फीस भूल गए हों?' },
  { id: 'hi-bills-03', lang: 'hi', category: 'bills', title: 'किराया और ईएमआई', body: 'बड़े तय खर्चे आ रहे हैं? सुनिश्चित करें कि व्यवस्था है।' },
  { id: 'hi-bills-04', lang: 'hi', category: 'bills', title: 'क्रेडिट कार्ड निगरानी', body: 'कार्ड की देय तिथि नज़दीक है? जल्दी भुगतान ब्याज बचाता है।' },
  { id: 'hi-log-01', lang: 'hi', category: 'logging', title: 'तुरंत दर्ज करें', body: 'आज कुछ खर्च किया? अभी 10 सेकंड, बाद की झंझट बचेगी।' },
  { id: 'hi-log-02', lang: 'hi', category: 'logging', title: 'रसीद स्कैन', body: 'कोई रसीद स्कैन करना रह गया? स्याही फीकी होने से पहले स्नैप करें।' },
  { id: 'hi-log-03', lang: 'hi', category: 'logging', title: 'नकद भी गिनें', body: 'नकद खर्च सबसे पहले भूलता है। ताज़ा है तभी दर्ज करें।' },
  { id: 'hi-reflect-01', lang: 'hi', category: 'reflection', title: 'धन चिंतन', body: 'एक मिनट: इस सप्ताह का सबसे समझदार खर्च कौनसा था?' },
  { id: 'hi-reflect-02', lang: 'hi', category: 'reflection', title: 'लक्ष्य जांच', body: 'क्या आज के खर्चे आपको बड़े लक्ष्य के पास ले जा रहे हैं?' },
  { id: 'hi-reflect-03', lang: 'hi', category: 'reflection', title: 'मासिक समीक्षा', body: 'महीने की कहानी लेन-देन में है। एक अध्याय पढ़ लीजिए।' },
  { id: 'hi-cheer-01', lang: 'hi', category: 'encouragement', title: 'स्थिर जीत', body: 'नीरस निरंतरता शानदार बजट को हराती है। लगे रहिए।' },
  { id: 'hi-cheer-02', lang: 'hi', category: 'encouragement', title: 'बधाई', body: 'सिर्फ ऐप खोलना ही आपको सबसे आगे रखता है। शाबाश!' },
  { id: 'hi-cheer-03', lang: 'hi', category: 'encouragement', title: 'प्रगति ही जीत', body: 'उत्तम बजट कोई नहीं बनाता। उपस्थिति ही असली खेल है।' },
];
