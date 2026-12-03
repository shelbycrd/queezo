import { File } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { Button, Card, Notice, ScreenContainer, Text, TextInput, useToast } from '../../src/components';
import { useCards, useDeckWrites } from '../../src/features/flashcards/api';
import {
  DECK_CARD_LIMIT, MAX_IMPORT_BYTES, SAMPLE_IMPORT, describeImportError, parseCardImport, plural, randomId,
} from '../../src/features/flashcards/logic';
import { spacing } from '../../src/theme';

/** JSON import, as the website's dialog: paste or choose a .json file, check it, then save all or nothing. */
export default function DeckImport() {
  const params = useLocalSearchParams<{ deckId: string }>();
  const deckId = Number(params.deckId);
  const router = useRouter();
  const toast = useToast();
  const cards = useCards(deckId);
  const { importCards } = useDeckWrites();
  const [text, setText] = useState('');
  const [checked, setChecked] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  // One ID per attempted content: a retry after a lost response is refused instead of duplicating cards.
  const importId = useRef(randomId());

  const room = DECK_CARD_LIMIT - (cards.data?.length ?? 0);
  const result = useMemo(() => (checked ? parseCardImport(text, room) : null), [checked, text, room]);

  function edit(value: string) {
    setText(value);
    setChecked(false);
    setServerError(null);
    importId.current = randomId();
  }

  async function chooseFile() {
    try {
      const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
      if (picked.canceled) return;
      const file = picked.result;
      // As on the website: a .json name or a JSON type is enough.
      if (!/\.json$/i.test(file.name) && file.type !== 'application/json') { toast.show('Choose a .json file.', 'error'); return; }
      if ((file.size ?? 0) > MAX_IMPORT_BYTES) { toast.show('This JSON is larger than 512 KB. Split it into smaller imports.', 'error'); return; }
      edit(await file.text());
      setChecked(true);
    } catch {
      toast.show('This file could not be read. Try another file or paste the JSON.', 'error');
    }
  }

  async function save() {
    const parsed = parseCardImport(text, room);
    setChecked(true);
    if (parsed.errors.length || importCards.isPending) return;
    setServerError(null);
    try {
      const response = await importCards.mutateAsync({ deckId, importId: importId.current, cards: parsed.cards });
      toast.show(`Imported ${plural(response.imported, 'card')}.`, 'success');
      router.back();
    } catch (error) {
      setServerError(describeImportError(describeError(error)));
    }
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Text tone="muted">Add up to {Math.max(room, 0)} more text cards. Each question and answer can be up to 250 characters. Photos can be added after importing.</Text>
      <Card>
        <Text variant="bodyStrong">JSON format</Text>
        <Text variant="caption" tone="muted" selectable style={{ fontFamily: undefined }}>{SAMPLE_IMPORT}</Text>
        <Button label="Use this example" variant="outline" onPress={() => edit(SAMPLE_IMPORT)} />
      </Card>
      <Button label="Choose a .json file" icon="document-outline" variant="secondary" onPress={() => void chooseFile()} />
      <TextInput
        label="Or paste JSON"
        value={text}
        onChangeText={edit}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        placeholder='{"cards": [{"front": "…", "back": "…"}]}'
      />
      {result?.errors.length ? (
        <Card>
          <Text variant="bodyStrong" tone="danger">Fix these before importing</Text>
          {result.errors.slice(0, 6).map((message, index) => <Text key={index} variant="caption" tone="danger">• {message}</Text>)}
          {result.errors.length > 6 ? <Text variant="caption" tone="muted">…and {result.errors.length - 6} more.</Text> : null}
        </Card>
      ) : result ? <Notice tone="info" message={`${plural(result.cards.length, 'card')} ready to import.`} /> : null}
      <Notice message={serverError} />
      <View style={{ gap: spacing.sm }}>
        <Button label="Check JSON" variant="outline" disabled={!text.trim()} onPress={() => setChecked(true)} />
        <Button label="Import cards" icon="cloud-upload-outline" loading={importCards.isPending} disabled={!text.trim() || room <= 0} onPress={() => void save()} />
      </View>
    </ScreenContainer>
  );
}
