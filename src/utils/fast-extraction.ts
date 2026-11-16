type KnownEntity = {
  title: string;
  type: string;
  tags?: string[];
};

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function conciseTitle(text: string) {
  let title = text
    .replace(/^(dzisiaj|jutro|pojutrze)\s*[,;:]?\s*/i, '')
    .replace(/^(muszę|musze|trzeba|powinnam|powinienem|pamiętaj(?:my)?(?:,?\s+żeby)?|pamietaj(?:my)?(?:,?\s+zeby)?)\s+/i, '')
    .replace(/[.!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) title = text.trim();
  title = title.charAt(0).toUpperCase() + title.slice(1);
  if (title.length > 88) {
    const shortened = title.slice(0, 85);
    title = `${shortened.slice(0, shortened.lastIndexOf(' ') || shortened.length)}…`;
  }
  return title;
}

function relationLabel(type: string) {
  if (type === 'ludzie') return 'dotyczy osoby';
  if (type === 'miejsca') return 'w miejscu';
  if (type === 'projekty') return 'część projektu';
  return 'powiązane z';
}

export function tryFastExtraction(text: string, today: string, knownEntities: KnownEntity[]) {
  const normalized = normalize(text);
  const isShort = text.length <= 260 && (text.match(/[.!?]+/g)?.length || 0) <= 2;
  const hasTaskIntent = /\b(musze|trzeba|powinnam|powinienem|pamietaj|zadzwonic|wyslac|kupic|kup|odebrac|umowic|ogarnac|zrobic|napisac|zaplacic|sprawdzic|zamowic)\b/.test(
    normalized
  );
  const hasIdeaIntent = /\b(pomysl|chce|mysle|rozwazam|moze|planuje)\b/.test(normalized);
  const requiresDeepAnalysis = /\b(zmarl|umar|nie zyje|rozstanie|zwolnili|zmiana pracy|od teraz|juz nie|zamiast)\b/.test(
    normalized
  );

  if (!isShort || requiresDeepAnalysis || (!hasTaskIntent && !hasIdeaIntent)) return null;

  const targetDate = /\bpojutrze\b/.test(normalized)
    ? addDays(today, 2)
    : /\bjutro\b/.test(normalized)
      ? addDays(today, 1)
      : /\bdzisiaj\b/.test(normalized)
        ? today
        : undefined;
  const ideaText = text.replace(
    /^(ostatnio\s+)?(coraz\s+częściej\s+)?(myślę|mysle|rozważam|rozwazam|chcę|chce)(\s*,?\s*że|\s*,?\s*ze)?\s+/i,
    ''
  );
  const title = conciseTitle(hasTaskIntent ? text : ideaText.split(/[.!?]/)[0]);
  const inputWords = normalized.split(' ');
  const mentioned = knownEntities.filter((entity) => {
    const entityName = normalize(entity.title);
    if (entityName.length < 3) return false;
    if (normalized.includes(entityName)) return true;

    const entityWords = entityName.split(' ').filter((word) => word.length >= 3);
    return entityWords.length > 0 && entityWords.every((word) => {
      const stemLength = Math.max(4, word.length - 2);
      const stem = word.slice(0, stemLength);
      return inputWords.some((inputWord) => inputWord === word || (stem.length >= 4 && inputWord.startsWith(stem)));
    });
  });

  const type = hasTaskIntent ? 'zadania' : 'pomysly';
  const contextTags = [
    normalized.includes('bizuteri') ? 'biżuteria' : null,
    normalized.includes('podroz') ? 'podróże' : null,
    normalized.includes('prac') || normalized.includes('zawod') ? 'praca' : null,
  ].filter((tag): tag is string => Boolean(tag));

  return {
    summary: `Zapisano ${hasTaskIntent ? 'zadanie' : 'pomysł'} „${title}”${mentioned.length ? ' i połączono je z pamięcią' : ''}.`,
    items: [
      {
        type,
        title,
        description: text.trim(),
        categories: [type],
        ...(hasTaskIntent && targetDate ? { target_date: targetDate } : {}),
        tags: [hasTaskIntent ? 'zadanie' : 'pomysł', ...contextTags, ...mentioned.map((entity) => entity.title.toLowerCase())].slice(0, 4),
        ai_classification_reason: hasTaskIntent
          ? 'Rozpoznano krótkie, jednoznaczne zobowiązanie do wykonania.'
          : 'Rozpoznano krótką ideę lub kierunek do dalszego rozwinięcia.',
        details: hasTaskIntent
          ? { priority: 'średni', ...(targetDate ? { due_date: targetDate } : {}) }
          : { stage: 'spontaniczny' },
      },
    ],
    temporal_facts: [],
    edges: mentioned.map((entity) => ({
      source_title: title,
      target_title: entity.title,
      label: relationLabel(entity.type),
    })),
    mutations: [],
    ambiguity: { has_ambiguity: false, question: '', options: [] },
  };
}
