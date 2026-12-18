import React, { useEffect, useState } from 'react';
import {
  Checkbox,
  Heading,
  Inline,
  Label,
  Link,
  LoadingButton,
  SectionMessage,
  Select,
  Stack,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { NEW_CAUSE_OPTION } from '../core/constant/knowledge';
import { initialRootCauseDraft } from '../core/gate/knowledge';
import { ErrorMessage } from './ErrorMessage';
import { INVOKE } from '../core/constant/invoke';
import { formatDateTime } from './format';

/**
 * 이슈 패널의 "Root cause": 이 티켓의 원인을 기존 원인으로 고르거나 새로 만들고 대책을 남깁니다.
 * 저장은 confirmRootCause 리졸버가 합니다 (원인 확정 기록, 원인 티켓 링크, 코멘트).
 */

const TITLE_MAX = 120;
const FIX_MAX = 500;

const CurrentRootCause = ({ resolution, categories }) => (
  <Stack space="space.050">
    <Text>
      {`${resolution.causeKey} ${resolution.causeTitle} (${categories[resolution.category] ?? resolution.category})`}
    </Text>
    <Text>Fix: {resolution.countermeasure}</Text>
    <Text>
      {resolution.verified
        ? 'Fix verified: the symptom no longer reproduces.'
        : 'Fix not verified yet.'}
      {resolution.at ? ` · ${formatDateTime(resolution.at)}` : ''}
    </Text>
  </Stack>
);

export const RootCause = ({ resolution, categories, done = false, onSaved }) => {
  const initial = initialRootCauseDraft(resolution);
  const [causes, setCauses] = useState(null);
  const [choice, setChoice] = useState(initial.choice);
  const [title, setTitle] = useState(initial.title);
  const [category, setCategory] = useState(initial.category);
  const [fix, setFix] = useState(initial.fix);
  const [verified, setVerified] = useState(initial.verified);
  const [markDone, setMarkDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    const applyCauses = (list) => {
      const resolved = initialRootCauseDraft(resolution, list);
      setCauses(list);
      setChoice((current) =>
        current === NEW_CAUSE_OPTION || (current && list.some((c) => c.key === current))
          ? current
          : resolved.choice,
      );
      if (resolved.choice === NEW_CAUSE_OPTION) {
        setTitle((current) => current || resolved.title);
        setCategory((current) => current ?? resolved.category);
      }
    };
    invoke(INVOKE.GET_KNOWN_CAUSES)
      .then((data) => {
        if (data.error) setError(data.error);
        applyCauses(data.causes ?? []);
      })
      .catch((err) => {
        setError(err.message);
        applyCauses([]);
      });
  }, [resolution]);

  const causeOptions = [
    ...(causes ?? []).map((c) => ({ label: `${c.key} ${c.title}`, value: c.key })),
    { label: 'New cause…', value: NEW_CAUSE_OPTION },
  ];
  const categoryOptions = Object.entries(categories).map(([value, label]) => ({ label, value }));
  const isNew = choice === NEW_CAUSE_OPTION;
  const validChoice = causes !== null && causeOptions.some((o) => o.value === choice);
  const ready = Boolean(fix.trim() && validChoice && (isNew ? title.trim() && category : choice));

  const applySaved = (result) => {
    setSaved(result);
    if (result.movedToDone) setMarkDone(false);
    if (result.cause?.created) {
      setCauses((list) => [...(list ?? []), result.cause]);
      setChoice(result.cause.key);
      setTitle('');
      setCategory(null);
    }
    onSaved(result.resolution, Boolean(result.movedToDone));
  };

  const recoverOnTimeout = async (err) => {
    if (!/timeout/i.test(err?.message ?? '')) return false;
    try {
      const refreshed = await invoke(INVOKE.GET_ISSUE_ANALYSIS);
      const savedResolution = refreshed?.knowledge?.resolution;
      if (savedResolution?.countermeasure !== fix.trim()) return false;
      applySaved({
        resolution: savedResolution,
        cause: {
          key: savedResolution.causeKey,
          title: savedResolution.causeTitle,
          category: savedResolution.causeCategory,
          url: null,
          created: false,
        },
        movedToDone: !done && markDone && Boolean(refreshed.done),
        warnings: [],
      });
      return true;
    } catch {
      return false;
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const result = await invoke(INVOKE.CONFIRM_ROOT_CAUSE, {
        ...(isNew ? { newCause: { title, category } } : { causeKey: choice }),
        countermeasure: fix,
        verified,
        markDone: !done && markDone,
      });
      if (result.error) setError(result.error);
      else applySaved(result);
    } catch (err) {
      if (!(await recoverOnTimeout(err))) setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Heading as="h4">Root cause</Heading>
      {resolution ? (
        <CurrentRootCause resolution={resolution} categories={categories} />
      ) : (
        <Text>
          When this ticket is solved, record what caused it and how it was fixed. The next step
          shows it for the next ticket with the same symptom.
        </Text>
      )}
      <Stack space="space.050">
        <Label labelFor="root-cause">Cause</Label>
        <Select
          inputId="root-cause"
          isLoading={causes === null}
          options={causeOptions}
          value={causeOptions.find((o) => o.value === choice) ?? null}
          onChange={(option) => option && setChoice(option.value)}
        />
      </Stack>
      {isNew && (
        <>
          <Stack space="space.050">
            <Label labelFor="root-cause-title">New cause</Label>
            <Textfield
              id="root-cause-title"
              value={title}
              maxLength={TITLE_MAX}
              placeholder="For example: uncertified cable at 4K120"
              onChange={(e) => setTitle(e.target.value)}
            />
          </Stack>
          <Stack space="space.050">
            <Label labelFor="root-cause-category">Category</Label>
            <Select
              inputId="root-cause-category"
              options={categoryOptions}
              value={categoryOptions.find((o) => o.value === category) ?? null}
              onChange={(option) => option && setCategory(option.value)}
            />
          </Stack>
        </>
      )}
      <Stack space="space.050">
        <Label labelFor="root-cause-fix">Fix</Label>
        <TextArea
          id="root-cause-fix"
          value={fix}
          maxLength={FIX_MAX}
          placeholder="For example: updated the sink firmware to 1.09"
          onChange={(e) => setFix(e.target.value)}
        />
      </Stack>
      <Checkbox
        label="Fix verified: the symptom no longer reproduces"
        isChecked={verified}
        onChange={(e) => setVerified(Boolean(e.target.checked))}
      />
      {!done && (
        <Checkbox
          label="Also move this ticket to Done"
          isChecked={markDone}
          onChange={(e) => setMarkDone(Boolean(e.target.checked))}
        />
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {saved && (
        <SectionMessage appearance={saved.warnings.length ? 'warning' : 'success'}>
          <Text>
            Saved and linked to{' '}
            {saved.cause.url ? (
              <Link href={saved.cause.url} openNewTab>
                {saved.cause.key}
              </Link>
            ) : (
              saved.cause.key
            )}
            {saved.cause.created ? ' (new cause ticket).' : '.'}
            {saved.movedToDone ? ' Moved this ticket to Done.' : ''}
          </Text>
          {saved.warnings.map((w) => (
            <Text key={w}>{w}</Text>
          ))}
        </SectionMessage>
      )}
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} isDisabled={!ready} onClick={save}>
          {resolution ? 'Update root cause' : 'Save root cause'}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};
