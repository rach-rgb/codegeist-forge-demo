import React, { useState } from 'react';
import {
  Heading,
  Inline,
  Label,
  List,
  ListItem,
  LoadingButton,
  Select,
  Stack,
  Tag,
  TagGroup,
  Text,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { descriptionSections } from '../core/analysis/ticket';
import { INVOKE } from '../core/constant/invoke';
import { ErrorMessage } from './ErrorMessage';

/**
 * 프로젝트 페이지의 티켓 미리보기: 요약·우선순위·담당자를 고쳐 Jira 티켓을 만듭니다.
 * inGate 이면 "3. Next step" 안의 하위 절로, 아니면(판정 게이트 없음) 세 번째 단계로 보입니다.
 */

export const TicketPreview = ({
  text,
  draft,
  priorities,
  gate,
  inGate = false,
  onCreated,
  onGateChanged,
}) => {
  const [summary, setSummary] = useState(draft.summary);
  const [pickedPriority, setPickedPriority] = useState(null);
  const [pickedAssignee, setPickedAssignee] = useState(undefined);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  const priority = pickedPriority ?? gate?.recommendation.priority ?? draft.priority;
  const recommendedAssignee = gate?.recommendation.assignee ?? null;
  const seenMembers = new Set();
  const memberOptions = (gate?.teams ?? []).flatMap((team) =>
    (team.members ?? [])
      .filter((m) => m?.accountId && !seenMembers.has(m.accountId) && seenMembers.add(m.accountId))
      .map((m) => ({
        label: `${m.name}${m.accountId === recommendedAssignee?.accountId ? ' (recommended)' : ''}`,
        value: m.accountId,
      })),
  );
  const assigneeOptions = [{ label: 'Unassigned', value: '' }, ...memberOptions];
  const defaultAssignee = recommendedAssignee?.accountId ?? '';
  const assignee =
    pickedAssignee !== undefined && assigneeOptions.some((o) => o.value === pickedAssignee)
      ? pickedAssignee
      : defaultAssignee;

  const create = async () => {
    setCreating(true);
    setError(null);
    try {
      const result = await invoke(INVOKE.CREATE_TICKET, {
        text,
        summary,
        priority,
        assigneeId: assignee || undefined,
        // The server re-runs the gate; choosing a new ticket against its recommendation is an override.
        override: Boolean(gate) && gate.recommendation.decision !== 'new',
      });
      if (result.gate) onGateChanged(result.gate);
      if (result.error) setError(result.error);
      else onCreated({ ...result, summary });
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Stack space="space.150">
      {inGate ? (
        <Heading as="h4">Ticket preview</Heading>
      ) : (
        <Heading as="h3">3. Ticket preview</Heading>
      )}
      <Stack space="space.050">
        <Label labelFor="ticket-summary">Summary</Label>
        <Textfield
          id="ticket-summary"
          value={summary}
          maxLength={255}
          onChange={(e) => setSummary(e.target.value)}
        />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="ticket-priority">Priority</Label>
        <Select
          inputId="ticket-priority"
          options={priorities.map((p) => ({ label: p, value: p }))}
          value={{ label: priority, value: priority }}
          onChange={(option) => setPickedPriority(option.value)}
        />
      </Stack>
      {memberOptions.length > 0 && (
        <Stack space="space.050">
          <Label labelFor="ticket-assignee">Assignee</Label>
          <Select
            inputId="ticket-assignee"
            options={assigneeOptions}
            value={assigneeOptions.find((o) => o.value === assignee) ?? assigneeOptions[0]}
            onChange={(option) => setPickedAssignee(option?.value ?? '')}
          />
        </Stack>
      )}
      <Stack space="space.050">
        <Text>Labels</Text>
        <TagGroup>
          {draft.labels.map((label) => (
            <Tag key={label} text={label} />
          ))}
        </TagGroup>
      </Stack>
      <Stack space="space.050">
        <Text weight="bold">The ticket description will contain</Text>
        <List type="unordered">
          {descriptionSections(draft).map((section) => (
            <ListItem key={section}>{section}</ListItem>
          ))}
        </List>
        <Text>
          Once it is created, open HDMI Analysis on the ticket to see the full analysis and the log.
        </Text>
      </Stack>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Inline>
        <LoadingButton appearance="primary" isLoading={creating} onClick={create}>
          {error ? 'Try again' : 'Create Jira ticket'}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};
