import {
  BookOpen,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Info,
  Search,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import {
  RULES_GUIDE_EN,
  RULES_GUIDE_SI,
  type RuleListItem,
  type RuleSection,
  type RuleSubSection,
} from '../data/rulesGuideData';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import { setRulesViewMode, type RulesViewMode } from '../store/slices/uiSlice';

const MODE_OPTIONS: Array<{ id: RulesViewMode; label: string; isSinhala?: boolean }> = [
  { id: 'si', label: 'සිංහල', isSinhala: true },
  { id: 'en', label: 'English' },
  { id: 'both', label: 'Both' },
];

function collectItemText(item: RuleListItem): string {
  const own = `${item.label ?? ''} ${item.text}`;
  const nested = item.children ? item.children.map(collectItemText).join(' ') : '';
  return `${own} ${nested}`;
}

function collectSectionText(section: RuleSection): string {
  const parts: string[] = [section.title, section.intro ?? ''];
  if (section.items) parts.push(...section.items.map(collectItemText));
  if (section.subSections) {
    for (const sub of section.subSections) {
      parts.push(sub.title, sub.intro ?? '', sub.note ?? '');
      parts.push(...sub.items.map(collectItemText));
    }
  }
  if (section.callout) parts.push(section.callout.label, section.callout.text);
  return parts.join(' ').toLowerCase();
}

interface RuleListRendererProps {
  items: RuleListItem[];
  listType?: 'ordered' | 'bullet';
  depth?: number;
  lang: 'si' | 'en';
  pairedItems?: RuleListItem[];
  muted?: boolean;
}

function RuleMultilevelList({
  items,
  listType = 'bullet',
  depth = 0,
  lang,
  pairedItems,
  muted = false,
}: RuleListRendererProps) {
  const isSinhala = lang === 'si';
  const isOrdered = listType === 'ordered';
  const isNested = depth > 0;

  return (
    <ul
      className={
        isNested
          ? 'mt-2 ml-2.5 sm:ml-3 pl-3.5 sm:pl-4 border-l border-slate-200 dark:border-slate-700/80 space-y-2'
          : 'space-y-2.5'
      }
      role={isOrdered ? 'list' : undefined}
    >
      {items.map((item, idx) => {
        const paired = pairedItems?.[idx];
        const markerTone =
          depth === 0
            ? 'bg-sky-600/12 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
            : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300';

        return (
          <li key={idx} className="flex items-start gap-2.5 sm:gap-3">
            {/* Marker */}
            {isOrdered ? (
              <span
                className={`mt-0.5 min-w-[22px] h-[22px] px-1 rounded-md text-[11px] font-bold font-num inline-flex items-center justify-center shrink-0 ${markerTone}`}
              >
                {idx + 1}
              </span>
            ) : depth === 0 ? (
              <span
                className="mt-[9px] w-1.5 h-1.5 rounded-full bg-sky-600 dark:bg-sky-400 shrink-0"
                aria-hidden="true"
              />
            ) : depth === 1 ? (
              <span
                className="mt-[9px] w-1.5 h-1.5 rounded-full border border-sky-500/80 dark:border-sky-400/80 bg-white dark:bg-slate-900 shrink-0"
                aria-hidden="true"
              />
            ) : (
              <span
                className="mt-[10px] w-1.5 h-[2px] rounded-full bg-slate-400 dark:bg-slate-500 shrink-0"
                aria-hidden="true"
              />
            )}

            <div className="min-w-0 flex-1">
              {/* Primary text */}
              <p
                className={`text-[14px] sm:text-[15px] ${
                  isSinhala ? 'font-sinhala' : 'leading-relaxed'
                } ${
                  muted
                    ? 'text-slate-500 dark:text-slate-400'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {item.label && (
                  <strong
                    className={`font-semibold ${
                      muted
                        ? 'text-slate-700 dark:text-slate-300'
                        : 'text-slate-900 dark:text-slate-100'
                    }${item.text ? ' mr-1.5' : ''}`}
                  >
                    {item.label}
                  </strong>
                )}
                {item.text && <span>{item.text}</span>}
              </p>

              {/* Paired English companion in Both mode */}
              {paired && (
                <p className="mt-1 text-[13px] sm:text-[13.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {paired.label && (
                    <strong
                      className={`font-semibold text-slate-600 dark:text-slate-300${
                        paired.text ? ' mr-1.5' : ''
                      }`}
                    >
                      {paired.label}
                    </strong>
                  )}
                  {paired.text && <span>{paired.text}</span>}
                </p>
              )}

              {/* Recursive nested multilevel list */}
              {item.children && item.children.length > 0 && (
                <RuleMultilevelList
                  items={item.children}
                  listType={item.subListType ?? 'bullet'}
                  depth={depth + 1}
                  lang={lang}
                  pairedItems={paired?.children}
                  muted={muted}
                />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

interface SubSectionBlockProps {
  sub: RuleSubSection;
  pairedSub?: RuleSubSection;
  lang: 'si' | 'en';
}

function SubSectionBlock({ sub, pairedSub, lang }: SubSectionBlockProps) {
  const isSinhala = lang === 'si';

  return (
    <div className="pt-4 first:pt-0">
      <div className="mb-2.5 flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
        <h4
          className={`text-sm sm:text-[15px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 ${
            isSinhala ? 'font-sinhala' : 'font-display'
          }`}
        >
          <span
            className="w-1.5 h-4 rounded-full bg-sky-500/80 dark:bg-sky-400/80 shrink-0"
            aria-hidden="true"
          />
          <span>{sub.title}</span>
        </h4>
        {pairedSub && (
          <span className="text-xs sm:text-[13px] font-medium text-slate-400 dark:text-slate-500 pl-3.5 sm:pl-0">
            {pairedSub.title}
          </span>
        )}
      </div>

      {sub.intro && (
        <div className="mb-3 pl-3.5">
          <p
            className={`text-sm text-slate-600 dark:text-slate-300 ${
              isSinhala ? 'font-sinhala' : 'leading-relaxed'
            }`}
          >
            {sub.intro}
          </p>
          {pairedSub?.intro && (
            <p className="mt-0.5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
              {pairedSub.intro}
            </p>
          )}
        </div>
      )}

      <div className="pl-1 sm:pl-3.5">
        <RuleMultilevelList
          items={sub.items}
          listType={sub.listType ?? 'bullet'}
          lang={lang}
          pairedItems={pairedSub?.items}
        />
      </div>

      {sub.note && (
        <div className="mt-3 ml-1 sm:ml-3.5 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70">
          <p
            className={`text-[13.5px] italic text-slate-600 dark:text-slate-300 ${
              isSinhala ? 'font-sinhala' : 'leading-relaxed'
            }`}
          >
            {sub.note}
          </p>
          {pairedSub?.note && (
            <p className="mt-1 text-[12.5px] italic leading-relaxed text-slate-500 dark:text-slate-400">
              {pairedSub.note}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function RulesGuideView() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const mode = useAppSelector((s) => s.ui.rulesViewMode);

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<string[]>([
    'overview',
    'setup',
  ]);

  const primaryGuide = mode === 'en' ? RULES_GUIDE_EN : RULES_GUIDE_SI;
  const primaryLang: 'si' | 'en' = mode === 'en' ? 'en' : 'si';
  const isBoth = mode === 'both';

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Search matches across both languages so players can type in English or Sinhala anytime
  const filteredIndices = useMemo(() => {
    if (!normalizedQuery) {
      return primaryGuide.sections.map((_, i) => i);
    }
    return primaryGuide.sections
      .map((_, i) => {
        const siText = collectSectionText(RULES_GUIDE_SI.sections[i]);
        const enText = collectSectionText(RULES_GUIDE_EN.sections[i]);
        return siText.includes(normalizedQuery) || enText.includes(normalizedQuery) ? i : -1;
      })
      .filter((i) => i >= 0);
  }, [normalizedQuery, primaryGuide.sections]);

  const allExpanded =
    filteredIndices.length > 0 &&
    filteredIndices.every((i) => expandedIds.includes(primaryGuide.sections[i].id));

  const toggleSection = (id: string) => {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleAll = () => {
    if (allExpanded) {
      setExpandedIds([]);
    } else {
      setExpandedIds(filteredIndices.map((i) => primaryGuide.sections[i].id));
    }
  };

  const handleJumpToSection = (id: string) => {
    setSearchQuery('');
    setExpandedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`rule-section-${id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header & Language Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-sky-600/12 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300 inline-flex items-center justify-center shrink-0 mt-0.5">
              <BookOpen size={20} />
            </span>
            <div className="min-w-0">
              <h2
                className={`text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 ${
                  primaryLang === 'si' ? 'font-sinhala leading-snug' : 'font-display'
                }`}
              >
                {primaryGuide.title}
              </h2>
              {isBoth && (
                <p className="font-display text-sm font-semibold text-sky-700 dark:text-sky-400 mt-0.5">
                  {RULES_GUIDE_EN.title}
                </p>
              )}
              <p
                className={`mt-1.5 text-sm text-slate-600 dark:text-slate-300 max-w-3xl ${
                  primaryLang === 'si' ? 'font-sinhala' : 'leading-relaxed'
                }`}
              >
                {primaryGuide.subtitle}
              </p>
              {isBoth && (
                <p className="mt-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400 max-w-3xl">
                  {RULES_GUIDE_EN.subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Segmented Language Switcher */}
          <div
            className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 shrink-0 self-start"
            role="tablist"
            aria-label={t('rules.langAria')}
          >
            {MODE_OPTIONS.map((opt) => {
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => dispatch(setRulesViewMode(opt.id))}
                  className={`relative min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors z-10 ${
                    opt.isSinhala ? 'font-sinhala' : ''
                  } ${
                    active
                      ? 'text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="rules-lang-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-lg bg-sky-600 -z-10"
                    />
                  )}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Expand/Collapse Bar */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={primaryGuide.searchPlaceholder}
              className={`w-full min-h-[42px] pl-10 pr-10 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 transition-colors ${
                primaryLang === 'si' ? 'font-sinhala' : ''
              }`}
              aria-label={primaryGuide.searchPlaceholder}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 transition-colors"
                aria-label={t('rules.clearSearch')}
              >
                <X size={15} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleToggleAll}
            disabled={filteredIndices.length === 0}
            className={`min-h-[42px] px-4 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              primaryLang === 'si' ? 'font-sinhala' : ''
            }`}
          >
            {allExpanded ? <ChevronsDownUp size={16} /> : <ChevronsUpDown size={16} />}
            <span>{allExpanded ? primaryGuide.collapseAll : primaryGuide.expandAll}</span>
          </button>
        </div>
      </section>

      {/* Multilevel Quick Table of Contents */}
      {!normalizedQuery && (
        <section
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5"
          aria-label={primaryGuide.tocHeading}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3
              className={`text-sm font-bold text-slate-900 dark:text-slate-100 ${
                primaryLang === 'si' ? 'font-sinhala' : 'font-display'
              }`}
            >
              {primaryGuide.tocHeading}
              {isBoth && (
                <span className="ml-2 font-display font-medium text-xs text-slate-400 dark:text-slate-500">
                  {RULES_GUIDE_EN.tocHeading}
                </span>
              )}
            </h3>
            <span className="text-xs font-num font-semibold text-slate-400 dark:text-slate-500">
              {t('rules.sectionsCount', { count: primaryGuide.sections.length })}
            </span>
          </div>

          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
            {primaryGuide.sections.map((sec, idx) => {
              const enSec = RULES_GUIDE_EN.sections[idx];
              const isOpen = expandedIds.includes(sec.id);
              return (
                <li key={sec.id}>
                  <button
                    type="button"
                    onClick={() => handleJumpToSection(sec.id)}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-left flex items-start gap-2.5 transition-colors border ${
                      isOpen
                        ? 'bg-sky-50/70 dark:bg-sky-950/35 border-sky-200/80 dark:border-sky-800/70 text-sky-900 dark:text-sky-100'
                        : 'bg-slate-50/60 dark:bg-slate-800/40 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="font-num text-xs font-bold text-sky-600 dark:text-sky-400 mt-0.5 w-5 shrink-0">
                      {String(sec.number).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-[13px] sm:text-sm font-semibold leading-snug ${
                          primaryLang === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {sec.title}
                      </span>
                      {isBoth && (
                        <span className="block text-[11.5px] font-medium text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                          {enSec.title}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Multilevel Rule Sections */}
      {filteredIndices.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center">
          <p
            className={`text-sm font-bold text-slate-900 dark:text-slate-100 ${
              primaryLang === 'si' ? 'font-sinhala' : 'font-display'
            }`}
          >
            {primaryGuide.noResultsTitle}
          </p>
          <p
            className={`mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 ${
              primaryLang === 'si' ? 'font-sinhala' : ''
            }`}
          >
            {primaryGuide.noResultsHint}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredIndices.map((idx) => {
            const section = primaryGuide.sections[idx];
            const pairedSection = isBoth ? RULES_GUIDE_EN.sections[idx] : undefined;
            const isOpen = Boolean(normalizedQuery) || expandedIds.includes(section.id);

            return (
              <article
                key={section.id}
                id={`rule-section-${section.id}`}
                className="scroll-mt-20 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={isOpen}
                  className="w-full min-h-[58px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-sky-600 text-white font-num text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                      {section.number}
                    </span>
                    <div className="min-w-0">
                      <h3
                        className={`text-[15px] sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug ${
                          primaryLang === 'si' ? 'font-sinhala' : 'font-display'
                        }`}
                      >
                        {section.title}
                      </h3>
                      {pairedSection && (
                        <p className="text-xs sm:text-[13px] font-medium text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                          {pairedSection.title}
                        </p>
                      )}
                    </div>
                  </div>
                  <motion.span
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="text-slate-400 dark:text-slate-500 shrink-0"
                    aria-hidden="true"
                  >
                    <ChevronDown size={19} />
                  </motion.span>
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-4">
                        {section.intro && (
                          <div>
                            <p
                              className={`text-[14px] sm:text-[15px] text-slate-600 dark:text-slate-300 ${
                                primaryLang === 'si' ? 'font-sinhala' : 'leading-relaxed'
                              }`}
                            >
                              {section.intro}
                            </p>
                            {pairedSection?.intro && (
                              <p className="mt-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                                {pairedSection.intro}
                              </p>
                            )}
                          </div>
                        )}

                        {section.items && section.items.length > 0 && (
                          <RuleMultilevelList
                            items={section.items}
                            listType={section.listType ?? 'bullet'}
                            lang={primaryLang}
                            pairedItems={pairedSection?.items}
                          />
                        )}

                        {section.subSections && section.subSections.length > 0 && (
                          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 space-y-4">
                            {section.subSections.map((sub, subIdx) => (
                              <SubSectionBlock
                                key={sub.id}
                                sub={sub}
                                pairedSub={pairedSection?.subSections?.[subIdx]}
                                lang={primaryLang}
                              />
                            ))}
                          </div>
                        )}

                        {section.callout && (
                          <div className="rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/70 px-4 py-3 flex items-start gap-3">
                            <Info
                              size={18}
                              className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                            />
                            <div className="min-w-0">
                              <p
                                className={`text-[14px] text-amber-950 dark:text-amber-100 ${
                                  primaryLang === 'si' ? 'font-sinhala' : 'leading-relaxed'
                                }`}
                              >
                                <strong className="font-bold mr-1.5">
                                  {section.callout.label}
                                </strong>
                                {section.callout.text}
                              </p>
                              {pairedSection?.callout && (
                                <p className="mt-1 text-[13px] leading-relaxed text-amber-900/80 dark:text-amber-200/80">
                                  <strong className="font-bold mr-1.5">
                                    {pairedSection.callout.label}
                                  </strong>
                                  {pairedSection.callout.text}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
