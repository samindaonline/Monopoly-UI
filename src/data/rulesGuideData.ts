export interface RuleListItem {
  label?: string;
  text: string;
  subListType?: 'ordered' | 'bullet';
  children?: RuleListItem[];
}

export interface RuleSubSection {
  id: string;
  title: string;
  intro?: string;
  listType?: 'ordered' | 'bullet';
  items: RuleListItem[];
  note?: string;
}

export interface RuleSection {
  id: string;
  number: number;
  title: string;
  intro?: string;
  listType?: 'ordered' | 'bullet';
  items?: RuleListItem[];
  subSections?: RuleSubSection[];
  callout?: {
    label: string;
    text: string;
  };
}

export interface RulesGuideContent {
  title: string;
  subtitle: string;
  tocHeading: string;
  searchPlaceholder: string;
  expandAll: string;
  collapseAll: string;
  noResultsTitle: string;
  noResultsHint: string;
  sourceLabel: string;
  sections: RuleSection[];
}

export const RULES_GUIDE_SI: RulesGuideContent = {
  title: 'මොනොපොලි (Monopoly) සම්පූර්ණ නීති පොත සහ මාර්ගෝපදේශය',
  subtitle:
    'මොනොපොලි ක්‍රීඩාව සඳහා වන මෙම අවසාන මාර්ගෝපදේශයට සාදරයෙන් පිළිගනිමු! මෙම නීති පොත මගින් ක්‍රීඩාවේ සියලුම නිල නීති ඉතා සරල සිංහලෙන් පැහැදිලි කර ඇත.',
  tocHeading: 'පටුන',
  searchPlaceholder: 'නීති, කුලිය, හිරගෙදර, උකස්... සොයන්න',
  expandAll: 'සියල්ල විවෘත කරන්න',
  collapseAll: 'සියල්ල වසන්න',
  noResultsTitle: 'ගැළපෙන නීති හමු නොවීය',
  noResultsHint: 'වෙනත් වචනයක් උත්සාහ කරන්න හෝ සෙවුම හිස් කරන්න.',
  sourceLabel: 'නිල නීති මාර්ගෝපදේශය',
  sections: [
    {
      id: 'overview',
      number: 1,
      title: 'ක්‍රීඩාවේ හැඳින්වීම සහ අරමුණ',
      listType: 'bullet',
      items: [
        {
          label: 'ක්‍රීඩකයින් ගණන:',
          text: '2 සිට 8 දක්වා.',
        },
        {
          label: 'ඉලක්කගත පිරිස:',
          text: 'වයස අවුරුදු 8 ට වැඩි ඕනෑම අයෙකුට (මෙහි වයස 16+ අයට පහසුවෙන් තේරුම් ගත හැකි පරිදි සරලව ලියා ඇත).',
        },
        {
          label: 'ප්‍රධාන අරමුණ:',
          text: 'දේපළ (Properties) මිලදී ගැනීම, කුලියට දීම සහ ගනුදෙනු කිරීම හරහා අනෙකුත් සියලුම ක්‍රීඩකයින් බංකොලොත් කිරීමයි. මුදල් ඉතිරි කරගෙන අවසානයටම රැඳී සිටින ක්‍රීඩකයා ජයග්‍රහණය කරයි!',
        },
      ],
    },
    {
      id: 'setup',
      number: 2,
      title: 'සූදානම් වීම සහ ක්‍රීඩාව ආරම්භ කිරීම',
      listType: 'ordered',
      items: [
        {
          label: 'බෝඩ් එක තැබීම:',
          text: 'බෝඩ් එක දිගහැර මේසය මැදින් තබන්න.',
        },
        {
          label: 'කාඩ්පත් තැබීම:',
          text: 'Chance සහ Community Chest කාඩ්පත් වෙන වෙනම කලවම් කර, බෝඩ් එකේ ඊට අදාළ තැන්වල මුහුණත යටට සිටින සේ තබන්න.',
        },
        {
          label: 'ටෝකන් තෝරාගැනීම:',
          text: 'සෑම ක්‍රීඩකයෙක්ම තමන් නියෝජනය කිරීමට ටෝකනයක් (ඉත්තෙක්) තෝරාගන්න. ඒවා සියල්ල GO කොටුවේ තබන්න.',
        },
        {
          label: 'බැංකුකරු තෝරාගැනීම:',
          text: 'එක් ක්‍රීඩකයෙක්ව බැංකුකරු (Banker) ලෙස තෝරාගන්න (3 වැනි කොටස බලන්න).',
        },
        {
          label: 'ආරම්භක මුදල් ලබාදීම:',
          text: 'බැංකුකරු විසින් සෑම ක්‍රීඩකයෙකුටම ඔවුන්ගේ ආරම්භක මුදල් බෙදා දිය යුතුය.',
          subListType: 'bullet',
          children: [
            {
              label: 'සාමාන්‍ය කඩදාසි මුදල් අනුව (එක් අයෙකුට $15,000 බැගින්):',
              text: '',
              subListType: 'bullet',
              children: [
                { text: '2 × $5,000' },
                { text: '4 × $1,000' },
                { text: '1 × $500' },
                { text: '2 × $200' },
                { text: '1 × $100' },
                { text: '1 × $50' },
                { text: '5 × $10' },
              ],
            },
            {
              label: 'සටහන:',
              text: 'මිලියන ගණනින් මුදල් ඇති Global Editions වලදී එක් අයෙකුට මිලියන 15 ක් ($15M) ලැබේ.',
            },
          ],
        },
        {
          label: 'පළමුව ක්‍රීඩා කරන්නේ කවුද?:',
          text: 'හැමෝම දාදු කැට (Dice) දෙකම දාන්න. වැඩිම එකතුවක් ගන්නා කෙනා පළමුව ක්‍රීඩා කරයි. ඉන්පසු ක්‍රීඩාව වම් පැත්තට (ඔරලෝසු කටු කැරකෙන දිශාවට) ගමන් කරයි.',
        },
      ],
    },
    {
      id: 'banker',
      number: 3,
      title: 'බැංකුකරුගේ කාර්යභාරය (The Banker\'s Role)',
      intro:
        'එක් ක්‍රීඩකයෙක් බැංකුකරු ලෙස ක්‍රියා කරයි. ඔහුද සාමාන්‍ය ක්‍රීඩකයෙකු ලෙස ක්‍රීඩා කරන්නේ නම්, ඔහුගේ පෞද්ගලික මුදල් සහ බැංකුවේ මුදල් සම්පූර්ණයෙන්ම වෙන් කර තබා ගත යුතුය.',
      subSections: [
        {
          id: 'bank-duties',
          title: 'බැංකුවේ රාජකාරි',
          listType: 'bullet',
          items: [
            { text: 'අයිතිකරුවන් නැති Title Deed (ඔප්පු) කාඩ්පත්, ගෙවල් සහ හෝටල් තබා ගැනීම.' },
            { text: 'ක්‍රීඩකයින්ට GO පසුවන විට ලැබෙන මුදල් දීම සහ ණය මුදල් ලබාදීම.' },
            { text: 'බදු (Taxes), දඩ මුදල්, දේපළ මිලදී ගන්නා මුදල් සහ උකස් මුදල් අය කර ගැනීම.' },
            { text: 'වෙන්දේසි (Auctions) මෙහෙයවීම.' },
            {
              label: 'බැංකුව කිසිදා බංකොලොත් නොවේ:',
              text: 'බැංකුවේ මුදල් කොළ අවසන් වුවහොත්, බැංකුකරුට සාමාන්‍ය කඩදාසිවල මුදලේ අගය ලියා ඒවා මුදල් ලෙස භාවිතා කළ හැක.',
            },
          ],
        },
      ],
    },
    {
      id: 'dice',
      number: 4,
      title: 'දාදු කැට සහ ගමන් කිරීමේ නීති (Dice & Movement)',
      intro: 'ඔබේ වාරයේදී දාදු කැට දෙකම දමා ලැබෙන මුළු එකතුවට අනුව ඉදිරියට යන්න.',
      subSections: [
        {
          id: 'step-by-step',
          title: 'පියවරෙන් පියවර',
          listType: 'ordered',
          items: [
            { label: 'දාදු කැට දැමීම:', text: 'කැට දෙකම දාන්න.' },
            { label: 'ගමන් කිරීම:', text: 'ලැබුණු මුළු එකතුවට අනුව ඔබේ ඉත්තා ඉදිරියට ගෙන යන්න.' },
            {
              label: 'ක්‍රියාත්මක වීම:',
              text: 'ඔබ නැවතුණු කොටුවට අදාළ දේ කරන්න (දේපළ මිලදී ගැනීම, කුලිය ගෙවීම, කාඩ්පතක් ගැනීම ආදිය).',
            },
            {
              label: 'වාරය අවසන් වීම:',
              text: 'එම කොටුවේ වැඩ අවසන් වූ පසු ඔබේ වාරය අවසන් වේ—නමුත් ඔබට Doubles වැටුණොත් එය වෙනස් වේ!',
            },
          ],
        },
        {
          id: 'doubles',
          title: 'Doubles (එකම අංකය දෙවරක්) වැටීම',
          listType: 'bullet',
          items: [
            {
              label: 'අමතර වාරයක්:',
              text: 'දාදු කැට දෙකේම එකම අංකය වැටුණොත් (උදා: 3 සහ 3), අදාළ කොටුවේ ක්‍රියාව කළ පසු ඔබට නැවතත් දාදු කැට දමා තවත් වාරයක් ක්‍රීඩා කළ හැක.',
            },
            {
              label: '3-Doubles නීතිය (හිරගෙදරට යාම):',
              text: 'ඔබට එකම වාරය තුළ දිගටම තුන් වතාවක් Doubles වැටුණොත්, 3 වන වතාවේදී ඔබට ඉදිරියට යා නොහැක. වහාම ඔබේ ඉත්තා හිරගෙදරට (Jail) යැවිය යුතුය.',
            },
          ],
        },
      ],
    },
    {
      id: 'buying',
      number: 5,
      title: 'කොටුවලට පැමිණීම සහ දේපළ මිලදී ගැනීම',
      intro:
        'මිලදී ගත හැකි ප්‍රධාන දේපළ වර්ග තුනකි: නගර/පාරවල් (පාට අනුව), ප්‍රවාහන/දුම්රිය ස්ථාන (Transports/Railroads) සහ බලශක්ති (Utilities).',
      subSections: [
        {
          id: 'unowned-property',
          title: 'අයිතිකරුවෙකු නැති දේපළක් (Unowned Property)',
          intro: 'එවැනි කොටුවකට ගිය විට ඔබට විකල්ප 2ක් ඇත:',
          listType: 'ordered',
          items: [
            {
              label: 'නියමිත මිලට මිලදී ගැනීම:',
              text: 'එහි සඳහන් මිල බැංකුවට ගෙවා ඔබට එය මිලදී ගත හැක. බැංකුව මගින් ඔබට එහි අයිතිය පෙන්වන Title Deed කාඩ්පත දෙනු ඇත.',
            },
            {
              label: 'වෙන්දේසි කිරීම (Auction):',
              text: 'ඔබ එය මිලදී ගැනීමට අකමැති නම්, බැංකුකරු වහාම එය වෙන්දේසි කළ යුතුය.',
              subListType: 'bullet',
              children: [
                { text: 'අඩුම මිලකට වුවද ලන්සුවක් (Bid) තැබිය හැක.' },
                {
                  text: 'එය එපා කිවූ ක්‍රීඩකයාටද වෙන්දේසියට සහභාගී විය හැක. වැඩිම මිලක් දෙන අයෙකුට එය හිමිවේ.',
                },
              ],
            },
          ],
        },
        {
          id: 'owned-property',
          title: 'වෙනත් අයෙකුට අයිති දේපළක් (Owned Property)',
          listType: 'bullet',
          items: [
            {
              text: 'ඔබ වෙනත් අයෙකුට අයිති (සහ උකස් කර නොමැති) දේපළකට ගියොත්, ඔබ ඔවුන්ට කුලිය (Rent) ගෙවිය යුතුය.',
            },
          ],
        },
      ],
    },
    {
      id: 'rent-mortgages',
      number: 6,
      title: 'කුලිය (Rent) සහ උකස් කිරීම (Mortgages)',
      subSections: [
        {
          id: 'rent-rules',
          title: 'කුලී නීති (Rent Rules)',
          listType: 'bullet',
          items: [
            {
              label: 'සාමාන්‍ය කුලිය:',
              text: 'Title Deed කාඩ්පතේ කුලිය කොපමණදැයි සඳහන් කර ඇත.',
            },
            {
              label: 'Double Rent (දෙගුණයක් කුලිය අය කිරීම):',
              text: 'යම් ක්‍රීඩකයෙකුට එකම පාට කාණ්ඩයේ (Color set) සියලුම දේපළ අයිති නම්, එම පාටේ ගෙවල් නැති සියලුම දේපළවලින් දෙගුණයක කුලියක් අය කළ හැක.',
            },
            {
              label: 'කුලිය ඉල්ලා සිටීම:',
              text: 'ඊළඟ ක්‍රීඩකයා දාදු කැට දාන්නට පෙර, දේපළේ අයිතිකරු විසින් කුලිය ඉල්ලා සිටිය යුතුය. ඔහුට එය අමතක වුවහොත් කුලිය අය කරගත නොහැක.',
            },
          ],
        },
        {
          id: 'utilities-rent',
          title: 'බලශක්ති (Utilities) සඳහා කුලිය',
          listType: 'bullet',
          items: [
            { label: '1ක් අයිති නම්:', text: 'කුලිය = 4 × (දාදු කැටවල එකතුව)' },
            { label: '2ම අයිති නම්:', text: 'කුලිය = 10 × (දාදු කැටවල එකතුව)' },
          ],
        },
        {
          id: 'railroads-rent',
          title: 'ප්‍රවාහන (Transports/Railroads) සඳහා කුලිය',
          listType: 'bullet',
          items: [
            { text: '1 ක් අයිති නම් = $25' },
            { text: '2 ක් අයිති නම් = $50' },
            { text: '3 ක් අයිති නම් = $100' },
            { text: '4 ම අයිති නම් = $200' },
          ],
        },
        {
          id: 'mortgaging',
          title: 'දේපළ උකස් කිරීම (Mortgaging Properties)',
          intro:
            'ඔබට වෙනත් කෙනෙකුට කුලිය ගෙවීමට හෝ දේපළ මිලදී ගැනීමට මුදල් අවශ්‍ය නම්, ඔබේ දේපළ බැංකුවට උකස් කළ හැක.',
          listType: 'ordered',
          items: [
            {
              label: 'පළමු කොන්දේසිය:',
              text: 'උකස් කිරීමට පෙර එම පාට කාණ්ඩයේ ඇති සියලුම ගෙවල්/හෝටල් අඩක් මිලට බැංකුවට විකුණා දැමිය යුතුය.',
            },
            {
              label: 'උකස් කිරීම:',
              text: 'කාඩ්පත මුහුණත යටට සිටින සේ හරවා, එහි පිටුපස ඇති උකස් මුදල (Mortgage Value) බැංකුවෙන් ලබාගන්න.',
            },
            {
              label: 'උකස් කළ පසු තත්ත්වය:',
              text: '',
              subListType: 'bullet',
              children: [
                {
                  text: 'දේපළේ අයිතිය තවදුරටත් ඔබට හිමිය. බැංකුවට එය විකිණිය නොහැක.',
                },
                {
                  text: 'නමුත් උකස් කර ඇති දේපළකින් වෙනත් අයෙකුගෙන් කුලිය අය කළ නොහැක.',
                },
              ],
            },
            {
              label: 'උකස බේරා ගැනීම (Unmortgaging):',
              text: 'නැවතත් කුලිය අය කිරීමට අවශ්‍ය නම්, උකස් කළ මුදලට 10% ක පොලියක්ද එකතු කර බැංකුවට ගෙවිය යුතුය.',
            },
          ],
        },
      ],
    },
    {
      id: 'buildings',
      number: 7,
      title: 'ගෙවල් සහ හෝටල් සෑදීම',
      intro:
        'ගෙවල් සෑදීම ක්‍රීඩාව ජයග්‍රහණය කිරීමට ඇති හොඳම ක්‍රමයයි, මන්ද එයින් ඔබට විශාල කුලියක් ලබා ගත හැක.',
      subSections: [
        {
          id: 'house-prereqs',
          title: 'ගෙවල් සෑදීමේ කොන්දේසි',
          listType: 'bullet',
          items: [
            { text: 'එකම පාට කාණ්ඩයේ සියලුම දේපළ ඔබට අයිති විය යුතුය.' },
            { text: 'එම කාණ්ඩයේ කිසිදු දේපළක් උකස් කර තිබිය නොහැක.' },
          ],
        },
        {
          id: 'buying-houses',
          title: 'ගෙවල් මිලදී ගැනීම',
          listType: 'bullet',
          items: [
            { text: 'කාඩ්පතේ සඳහන් මිල බැංකුවට ගෙවා ගෙවල් මිලදී ගත හැක.' },
            {
              label: 'සමානව සෑදීමේ නීතිය (The Even Building Rule):',
              text: 'ඔබ ගෙවල් සෑදිය යුත්තේ සෑම දේපළකටම සමානවය. එක් දේපළකට ගෙවල් 2ක් දැමීමට පෙර, එම පාට කාණ්ඩයේ අනෙක් සියලු දේපළවලට අවම වශයෙන් එක් ගෙයක් හෝ තිබිය යුතුය.',
            },
            {
              label: 'ගෙවල් මාරු කළ නොහැක:',
              text: 'එක් දේපළකට දැමූ ගෙවල් ඉවත් කර වෙනත් දේපළකට මාරු කළ නොහැක.',
            },
          ],
        },
        {
          id: 'hotels',
          title: 'හෝටල් (Hotels) සෑදීම',
          listType: 'bullet',
          items: [
            { text: 'යම් දේපළකට හෝටලයක් සෑදීමට නම්, එහි දැනටමත් ගෙවල් 4ක් තිබිය යුතුය.' },
            {
              text: 'ගෙවල් 4ක් ඇති විට, හෝටලයේ මිල ගෙවා, අර ගෙවල් 4 බැංකුවට ආපසු දී හෝටලයක් තබා ගත හැක. (එක් දේපළකට තැබිය හැක්කේ එක් හෝටලයක් පමණි).',
            },
          ],
        },
        {
          id: 'shortage',
          title: 'බැංකුවේ ගෙවල් අවසන් වීම (Housing Shortage)',
          listType: 'bullet',
          items: [
            { text: 'බැංකුවේ ඇත්තේ ගෙවල් 32ක් සහ හෝටල් 12ක් පමණි.' },
            {
              text: 'බැංකුවේ ගෙවල් අවසන් වී ඇත්නම්, වෙනත් අයෙකු තම ගෙවල් බැංකුවට විකුණන තුරු කිසිවෙකුට අලුතින් ගෙවල් සෑදිය නොහැක.',
            },
            { text: 'ගෙවල් නොමැතිව එකවර හෝටල් මිලදී ගත නොහැක.' },
          ],
        },
      ],
    },
    {
      id: 'trading',
      number: 8,
      title: 'ක්‍රීඩකයන් අතර හුවමාරු කිරීම් සහ ගනුදෙනු (Trading)',
      intro:
        'ක්‍රීඩකයන්ට තමන් අතර දේපළ හා මුදල් හුවමාරු කරගත හැක. මෙය ක්‍රීඩාවේ ඉතා වැදගත් කොටසකි.',
      subSections: [
        {
          id: 'trading-rules',
          title: 'ගනුදෙනු නීති',
          listType: 'bullet',
          items: [
            {
              label: 'කාලය:',
              text: 'ඔබේ වාරයේදී හෝ වෙනත් අයෙකුගේ වාර දෙකක් අතරමැදදී ගනුදෙනු කළ හැක.',
            },
            {
              label: 'හුවමාරු කළ හැකි දේවල්:',
              text: 'ගෙවල් නැති දේපළ, උකස් කළ දේපළ, මුදල් සහ \'හිරෙන් නිදහස් වීමේ\' (Get Out of Jail Free) කාඩ්පත්.',
            },
            {
              label: 'හුවමාරු කළ නොහැකි දේවල්:',
              text: '',
              subListType: 'bullet',
              children: [
                {
                  text: 'ගෙවල්/හෝටල් ඇති දේපළ (ඒවා පළමුව බැංකුවට විකිණිය යුතුය).',
                },
                { text: 'ණය මුදල් ලබාදීම්.' },
                {
                  text: 'අනාගත පොරොන්දු (උදා: "මට මේක දුන්නොත් මම ඔයාගෙන් කුලිය ගන්නේ නෑ" වැනි දේවල් බැරිය).',
                },
              ],
            },
          ],
        },
        {
          id: 'trading-mortgaged',
          title: 'උකස් කළ දේපළක් හුවමාරු කිරීම',
          listType: 'bullet',
          items: [
            {
              text: 'ඔබ වෙනත් අයෙකුගෙන් උකස් කළ දේපළක් ලබා ගන්නේ නම්, ලබාගත් වහාම එහි වටිනාකමින් 10% ක මුදලක් බැංකුවට ගෙවිය යුතුය.',
            },
            {
              text: 'ඉන්පසු ඔබට එය වහාම උකසින් බේරා ගැනීමට හෝ දිගටම උකස් කර තබා ගැනීමට තීරණය කළ හැක.',
            },
          ],
        },
      ],
    },
    {
      id: 'jail',
      number: 9,
      title: 'හිරගෙදර (Jail) නීති',
      subSections: [
        {
          id: 'going-to-jail',
          title: 'හිරගෙදරට යන අවස්ථා',
          listType: 'ordered',
          items: [
            { text: '"Go to Jail" කොටුවට පැමිණීම.' },
            { text: '"Go Directly to Jail" ලෙස සඳහන් කාඩ්පතක් ලැබීම.' },
            { text: 'එකම වාරයේදී දිගටම 3 පාරක් Doubles වැටීම.' },
          ],
          note: 'ඔබ සාමාන්‍ය පරිදි ගමන් කර Jail කොටුවට පැමිණියහොත් එය "Just Visiting" ලෙස සැලකෙන අතර කිසිදු දඬුවමක් නැත.',
        },
        {
          id: 'while-sent',
          title: 'හිරගෙදරට ගිය විට',
          listType: 'bullet',
          items: [
            {
              text: 'වහාම ඔබේ ඉත්තා හිරගෙදරට යැවිය යුතු අතර ඔබේ වාරය එතැනින් අවසන් වේ.',
            },
            {
              text: 'GO කොටුව පසුවී ගියත් ඔබට ලැබෙන $2,000 ක මුදල නොලැබේ.',
            },
          ],
        },
        {
          id: 'getting-out',
          title: 'හිරෙන් නිදහස් වීම',
          intro: 'මෙම ක්‍රම 3න් එකක් භාවිතා කළ හැක:',
          listType: 'ordered',
          items: [
            {
              label: '$500 ක දඩය ගෙවීම:',
              text: 'ඔබේ ඊළඟ වාරයේදී දාදු කැට දැමීමට පෙර දඩය ගෙවා සාමාන්‍ය පරිදි ඉදිරියට යා හැක.',
            },
            {
              label: '"Get Out of Jail Free" කාඩ්පත භාවිතය:',
              text: 'ඔබ සතු එවැනි කාඩ්පතක් භාවිතා කිරීම.',
            },
            {
              label: 'Doubles ලබාගැනීම:',
              text: 'දඩය නොගෙවා ඔබේ වාරයේදී දාදු කැට දාන්න. Doubles වැටුණොත් නොමිලේ හිරෙන් එළියට විත් අදාළ ගණන ඉදිරියට යා හැක. (නමුත් Doubles වැටුණු නිසා අමතර වාරයක් නොලැබේ).',
              subListType: 'bullet',
              children: [
                {
                  text: 'ඔබට මෙලෙස උත්සාහ කළ හැක්කේ වාර 3ක් පමණි. 3 වන වාරයේදීත් Doubles නොවැටුණොත් අනිවාර්යයෙන්ම $500 දඩය ගෙවා ඒ අවස්ථාවේ දාදු කැටවල එකතුවට සමානව ඉදිරියට යා යුතුය.',
                },
              ],
            },
          ],
        },
      ],
      callout: {
        label: 'වැදගත්:',
        text: 'ඔබ හිරගෙදර සිටින අතරතුරදී වුවද ඔබට අන් අයගෙන් කුලිය අය කිරීමට, ගෙවල් සෑදීමට, සහ ගනුදෙනු (Trades) කිරීමට පුළුවන!',
      },
    },
    {
      id: 'bankruptcy',
      number: 10,
      title: 'බංකොලොත් වීම (Bankruptcy) සහ ජයග්‍රහණය කිරීම',
      subSections: [
        {
          id: 'bankrupt-rules',
          title: 'බංකොලොත් වීම',
          intro:
            'ඔබට යම් අයෙකුට ගෙවීමට ඇති මුදල ඔබේ අතේ ඇති මුදල්වලට වඩා වැඩි නම්, ඔබ සතු සියලු ගෙවල් බැංකුවට විකුණා, දේපළ උකස් කර මුදල් සෙවිය යුතුය. එසේ කරත් ණය ගෙවාගත නොහැකි නම් ඔබ බංකොලොත් (Bankrupt) වේ.',
          listType: 'ordered',
          items: [
            {
              label: 'වෙනත් ක්‍රීඩකයෙකුට ණය වී බංකොලොත් වුවහොත්:',
              text: 'ඔබේ අතේ ඉතිරි වී ඇති මුදල් සහ ඔබ සතු සියලු දේපළ (උකස් කළ ඒවාද ඇතුළුව) එම ක්‍රීඩකයාට දිය යුතුය.',
            },
            {
              label: 'බැංකුවට ණය වී බංකොලොත් වුවහොත් (බදු/දඩ මුදල් නිසා):',
              text: 'ඔබේ සියලු දේපළ බැංකුවට හිමිවන අතර, බැංකුව ඒවා අන් අය අතර වෙන්දේසි කරයි. ඔබ ක්‍රීඩාවෙන් ඉවත් වේ.',
            },
          ],
        },
        {
          id: 'winning',
          title: 'ජයග්‍රහණය',
          listType: 'bullet',
          items: [
            {
              text: 'අනෙකුත් සියලුම ක්‍රීඩකයින් බංකොලොත් වී ක්‍රීඩාවෙන් ඉවත් වූ පසු, අවසානයට ඉතිරි වන එකම ක්‍රීඩකයා මොනොපොලි තරගයේ ජයග්‍රාහකයා බවට පත්වේ!',
            },
          ],
        },
      ],
    },
  ],
};

export const RULES_GUIDE_EN: RulesGuideContent = {
  title: 'Complete Monopoly Rulebook & Guide',
  subtitle:
    'Welcome to the ultimate guide for Monopoly! This rulebook explains all the official rules clearly and simply for quick reference during play.',
  tocHeading: 'Table of Contents',
  searchPlaceholder: 'Search rules, rent, jail, mortgage...',
  expandAll: 'Expand All',
  collapseAll: 'Collapse All',
  noResultsTitle: 'No matching rules found',
  noResultsHint: 'Try a different keyword or clear the search box.',
  sourceLabel: 'Official Rules Reference',
  sections: [
    {
      id: 'overview',
      number: 1,
      title: 'Game Overview & Objective',
      listType: 'bullet',
      items: [
        {
          label: 'Number of Players:',
          text: '2 to 8 players.',
        },
        {
          label: 'Audience:',
          text: 'Anyone aged 8+ (written clearly and simply so players aged 16+ can easily follow).',
        },
        {
          label: 'Main Objective:',
          text: 'Buy properties, collect rent, and trade to bankrupt all other players. The last player remaining with money wins!',
        },
      ],
    },
    {
      id: 'setup',
      number: 2,
      title: 'Setup & Starting the Game',
      listType: 'ordered',
      items: [
        {
          label: 'Set the Board:',
          text: 'Unfold the board and place it in the center of the table.',
        },
        {
          label: 'Place the Cards:',
          text: 'Shuffle the Chance and Community Chest decks separately and place them face down on their matching board spaces.',
        },
        {
          label: 'Choose Tokens:',
          text: 'Each player chooses a token to represent them and places it on the GO space.',
        },
        {
          label: 'Choose the Banker:',
          text: 'Select one player to act as the Banker (see Section 3).',
        },
        {
          label: 'Distribute Starting Cash:',
          text: 'The Banker hands each player their starting money.',
          subListType: 'bullet',
          children: [
            {
              label: 'Standard paper cash breakdown ($15,000 per player):',
              text: '',
              subListType: 'bullet',
              children: [
                { text: '2 × $5,000' },
                { text: '4 × $1,000' },
                { text: '1 × $500' },
                { text: '2 × $200' },
                { text: '1 × $100' },
                { text: '1 × $50' },
                { text: '5 × $10' },
              ],
            },
            {
              label: 'Note:',
              text: 'In Global Editions using millions, each player starts with 15 Million ($15M).',
            },
          ],
        },
        {
          label: 'Who Goes First?:',
          text: 'Everyone rolls both dice. The highest total goes first, and play continues clockwise (to the left).',
        },
      ],
    },
    {
      id: 'banker',
      number: 3,
      title: 'The Banker\'s Role',
      intro:
        'One player serves as the Banker. If they also play as a regular player, they must keep their personal money completely separate from the Bank\'s money.',
      subSections: [
        {
          id: 'bank-duties',
          title: 'Duties of the Bank',
          listType: 'bullet',
          items: [
            { text: 'Hold all unowned Title Deed cards, houses, and hotels.' },
            { text: 'Pay salaries when players pass GO and issue loans.' },
            { text: 'Collect taxes, fines, property purchase payments, and mortgage payments.' },
            { text: 'Conduct property auctions.' },
            {
              label: 'The Bank Never Goes Bankrupt:',
              text: 'If the Bank runs out of cash notes, the Banker can write values on ordinary paper and use them as money.',
            },
          ],
        },
      ],
    },
    {
      id: 'dice',
      number: 4,
      title: 'Dice & Movement Rules',
      intro: 'On your turn, roll both dice and move forward by the combined total.',
      subSections: [
        {
          id: 'step-by-step',
          title: 'Step by Step',
          listType: 'ordered',
          items: [
            { label: 'Roll the Dice:', text: 'Roll both dice together.' },
            { label: 'Move:', text: 'Move your token forward according to the total rolled.' },
            {
              label: 'Resolve the Space:',
              text: 'Carry out the action for the space you land on (buy property, pay rent, draw a card, etc.).',
            },
            {
              label: 'End Turn:',
              text: 'Once resolved, your turn ends—unless you rolled Doubles!',
            },
          ],
        },
        {
          id: 'doubles',
          title: 'Rolling Doubles',
          listType: 'bullet',
          items: [
            {
              label: 'Extra Turn:',
              text: 'If both dice show the same number (e.g., 3 and 3), complete the space\'s action and then roll again for an extra turn.',
            },
            {
              label: '3-Doubles Rule (Go to Jail):',
              text: 'If you roll Doubles three times in a row on the same turn, do not move on the third roll. Send your token straight to Jail immediately.',
            },
          ],
        },
      ],
    },
    {
      id: 'buying',
      number: 5,
      title: 'Landing on Spaces & Buying Properties',
      intro:
        'There are three main types of buyable properties: color-group Cities/Streets, Transports/Railroads, and Utilities.',
      subSections: [
        {
          id: 'unowned-property',
          title: 'Unowned Property',
          intro: 'When you land on an unowned property, you have 2 options:',
          listType: 'ordered',
          items: [
            {
              label: 'Buy at Listed Price:',
              text: 'Pay the listed price to the Bank and receive the Title Deed card confirming ownership.',
            },
            {
              label: 'Send to Auction:',
              text: 'If you decline to buy it, the Banker must immediately put the property up for auction.',
              subListType: 'bullet',
              children: [
                { text: 'Bidding can start at any amount, even very low.' },
                {
                  text: 'The player who declined can still join the bidding. The highest bidder wins the property.',
                },
              ],
            },
          ],
        },
        {
          id: 'owned-property',
          title: 'Owned Property',
          listType: 'bullet',
          items: [
            {
              text: 'If you land on a property owned by another player (and not mortgaged), you must pay them rent.',
            },
          ],
        },
      ],
    },
    {
      id: 'rent-mortgages',
      number: 6,
      title: 'Rent & Mortgages',
      subSections: [
        {
          id: 'rent-rules',
          title: 'Rent Rules',
          listType: 'bullet',
          items: [
            {
              label: 'Standard Rent:',
              text: 'The exact rent due is printed on the property\'s Title Deed card.',
            },
            {
              label: 'Double Rent:',
              text: 'If a player owns all properties in the same color set, they may charge double rent on any unimproved (no houses) property in that set.',
            },
            {
              label: 'Asking for Rent:',
              text: 'The owner must ask for rent before the next player rolls the dice. If they forget, rent cannot be collected.',
            },
          ],
        },
        {
          id: 'utilities-rent',
          title: 'Rent for Utilities',
          listType: 'bullet',
          items: [
            { label: 'If you own 1:', text: 'Rent = 4 × (dice total)' },
            { label: 'If you own both:', text: 'Rent = 10 × (dice total)' },
          ],
        },
        {
          id: 'railroads-rent',
          title: 'Rent for Transports / Railroads',
          listType: 'bullet',
          items: [
            { text: '1 owned = $25' },
            { text: '2 owned = $50' },
            { text: '3 owned = $100' },
            { text: 'All 4 owned = $200' },
          ],
        },
        {
          id: 'mortgaging',
          title: 'Mortgaging Properties',
          intro:
            'If you need cash to pay rent or buy property, you can mortgage your properties to the Bank.',
          listType: 'ordered',
          items: [
            {
              label: 'First Requirement:',
              text: 'Before mortgaging, sell all houses/hotels in that color set back to the Bank at half price.',
            },
            {
              label: 'Mortgage the Deed:',
              text: 'Flip the Title Deed card face down and collect the Mortgage Value printed on the back from the Bank.',
            },
            {
              label: 'While Mortgaged:',
              text: '',
              subListType: 'bullet',
              children: [
                {
                  text: 'You still own the property. The Bank cannot sell it to anyone else.',
                },
                {
                  text: 'However, you cannot collect rent on a mortgaged property.',
                },
              ],
            },
            {
              label: 'Unmortgaging:',
              text: 'To collect rent again, repay the mortgage value plus 10% interest to the Bank.',
            },
          ],
        },
      ],
    },
    {
      id: 'buildings',
      number: 7,
      title: 'Building Houses & Hotels',
      intro:
        'Building houses is the best way to win, as it dramatically increases the rent you collect.',
      subSections: [
        {
          id: 'house-prereqs',
          title: 'Requirements to Build',
          listType: 'bullet',
          items: [
            { text: 'You must own every property in the same color group.' },
            { text: 'No property in that color group may be mortgaged.' },
          ],
        },
        {
          id: 'buying-houses',
          title: 'Buying Houses',
          listType: 'bullet',
          items: [
            { text: 'Pay the house cost shown on the Title Deed card to the Bank.' },
            {
              label: 'The Even Building Rule:',
              text: 'Houses must be built evenly across the color set. Before placing a second house on any property, every other property in that color set must have at least one house.',
            },
            {
              label: 'No Moving Houses:',
              text: 'Once placed on a property, houses cannot be shifted to another property.',
            },
          ],
        },
        {
          id: 'hotels',
          title: 'Building Hotels',
          listType: 'bullet',
          items: [
            { text: 'To build a hotel on a property, it must already have 4 houses.' },
            {
              text: 'Pay the hotel price, return the 4 houses to the Bank, and place 1 hotel on the property (limit: 1 hotel per property).',
            },
          ],
        },
        {
          id: 'shortage',
          title: 'Housing Shortage',
          listType: 'bullet',
          items: [
            { text: 'The Bank has only 32 houses and 12 hotels.' },
            {
              text: 'If the Bank runs out of houses, no one may build new houses until another player sells houses back to the Bank.',
            },
            { text: 'You cannot skip houses and buy a hotel directly.' },
          ],
        },
      ],
    },
    {
      id: 'trading',
      number: 8,
      title: 'Trading & Deals Between Players',
      intro:
        'Players can trade properties and money with each other. Strategic trading is a key part of Monopoly.',
      subSections: [
        {
          id: 'trading-rules',
          title: 'Trading Rules',
          listType: 'bullet',
          items: [
            {
              label: 'Timing:',
              text: 'Trades may be made during your turn or between other players\' turns.',
            },
            {
              label: 'What Can Be Traded:',
              text: 'Unimproved properties (no houses), mortgaged properties, cash, and "Get Out of Jail Free" cards.',
            },
            {
              label: 'What Cannot Be Traded:',
              text: '',
              subListType: 'bullet',
              children: [
                {
                  text: 'Properties with houses/hotels (buildings must be sold back to the Bank first).',
                },
                { text: 'Cash loans between players.' },
                {
                  text: 'Future promises (e.g., "If you give me this, I won\'t charge you rent").',
                },
              ],
            },
          ],
        },
        {
          id: 'trading-mortgaged',
          title: 'Trading a Mortgaged Property',
          listType: 'bullet',
          items: [
            {
              text: 'If you receive a mortgaged property in a trade, you must immediately pay 10% of its mortgage value to the Bank.',
            },
            {
              text: 'After paying the fee, you may either lift the mortgage right away or keep it mortgaged.',
            },
          ],
        },
      ],
    },
    {
      id: 'jail',
      number: 9,
      title: 'Jail Rules',
      subSections: [
        {
          id: 'going-to-jail',
          title: 'Ways You Go to Jail',
          listType: 'ordered',
          items: [
            { text: 'Landing on the "Go to Jail" space.' },
            { text: 'Drawing a card that says "Go Directly to Jail".' },
            { text: 'Rolling Doubles 3 times in a row on the same turn.' },
          ],
          note: 'If you land on the Jail corner through normal movement, you are simply "Just Visiting" with no penalty.',
        },
        {
          id: 'while-sent',
          title: 'When Sent to Jail',
          listType: 'bullet',
          items: [
            {
              text: 'Move your token straight to Jail immediately; your turn ends right there.',
            },
            {
              text: 'You do not collect the $2,000 GO salary even if you pass GO on the way.',
            },
          ],
        },
        {
          id: 'getting-out',
          title: 'Getting Out of Jail',
          intro: 'Choose any one of these 3 methods:',
          listType: 'ordered',
          items: [
            {
              label: 'Pay the $500 Fine:',
              text: 'Before rolling on your next turn, pay $500 and move normally.',
            },
            {
              label: 'Use a "Get Out of Jail Free" Card:',
              text: 'Play a card you own to leave Jail immediately.',
            },
            {
              label: 'Roll Doubles:',
              text: 'Skip the fine and roll on your turn. If you roll Doubles, exit Jail for free and move forward that total (you do not get an extra turn).',
              subListType: 'bullet',
              children: [
                {
                  text: 'You get up to 3 attempts. If you still fail to roll Doubles on your 3rd turn, you must pay the $500 fine and move forward by that roll.',
                },
              ],
            },
          ],
        },
      ],
      callout: {
        label: 'Important:',
        text: 'Even while in Jail, you can still collect rent, build houses/hotels, and make trades with other players!',
      },
    },
    {
      id: 'bankruptcy',
      number: 10,
      title: 'Bankruptcy & Winning',
      subSections: [
        {
          id: 'bankrupt-rules',
          title: 'Going Bankrupt',
          intro:
            'If you owe more than the cash you have, you must sell houses back to the Bank and mortgage properties to raise funds. If you still cannot pay your debt, you are Bankrupt.',
          listType: 'ordered',
          items: [
            {
              label: 'If You Owe Another Player:',
              text: 'Hand over all remaining cash and every property you own (including mortgaged ones) to that player.',
            },
            {
              label: 'If You Owe the Bank (Taxes/Fines):',
              text: 'The Bank takes all your properties and auctions them off to the remaining players. You are eliminated from the game.',
            },
          ],
        },
        {
          id: 'winning',
          title: 'Winning the Game',
          listType: 'bullet',
          items: [
            {
              text: 'Once all other players have gone bankrupt and left the game, the last remaining player is crowned the Monopoly winner!',
            },
          ],
        },
      ],
    },
  ],
};
