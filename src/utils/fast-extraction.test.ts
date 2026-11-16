import test from 'node:test';
import assert from 'node:assert/strict';
import { tryFastExtraction } from './fast-extraction';

test('fast extraction creates and links a short explicit task', () => {
  const result = tryFastExtraction(
    'Jutro muszę zadzwonić do Kasi i umówić spotkanie w Warszawie.',
    '2026-11-12',
    [
      { title: 'Kasia', type: 'ludzie' },
      { title: 'Warszawa', type: 'miejsca' },
    ]
  );

  assert.ok(result);
  assert.equal(result.items[0].type, 'zadania');
  assert.equal(result.items[0].target_date, '2026-11-13');
  assert.equal(result.edges.length, 2);
  assert.deepEqual(
    result.edges.map((edge) => edge.target_title),
    ['Kasia', 'Warszawa']
  );
});

test('fast extraction delegates complex life changes to Bielik', () => {
  const result = tryFastExtraction('Muszę pamiętać, że Kasia zmarła i od teraz wszystko się zmieniło.', '2026-11-12', [
    { title: 'Kasia', type: 'ludzie' },
  ]);
  assert.equal(result, null);
});

test('fast extraction delegates unstructured reflections to Bielik', () => {
  const result = tryFastExtraction('Czas płynie inaczej, kiedy wracam myślami do dzieciństwa.', '2026-11-12', []);
  assert.equal(result, null);
});

test('fast extraction captures a short idea without invoking Bielik', () => {
  const result = tryFastExtraction(
    'Myślę, że chcę połączyć projektowanie biżuterii z podróżami.',
    '2026-11-12',
    []
  );
  assert.ok(result);
  assert.equal(result.items[0].type, 'pomysly');
  assert.deepEqual(result.items[0].tags.slice(0, 3), ['pomysł', 'biżuteria', 'podróże']);
});
