import React from 'react';
import {
  Heading,
  Link,
  List,
  ListItem,
  ProgressTracker,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';
import { GateProblems } from './GateProblems';
import { GUIDE_KIND, GUIDE_TITLES, PROGRESS_STEPS } from '../core/constant/gateGuide';

/**
 * 판정 게이트의 "What to do" 탭: 일반 사용자에게 어떻게 해결할 수 있는지와,
 * 해결이 안 되면 티켓이 어디로 가는지를 알려 줍니다. 데이터는 core/gate/guide.js 의 buildGateGuide 가 만듭니다.
 */

const ticketLink = (key, url) =>
  url ? (
    <Link key={key} href={url} openNewTab>
      {key}
    </Link>
  ) : (
    key
  );

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const FixCard = ({ guide }) => {
  const proven = guide.kind === GUIDE_KIND.PROVEN;
  return (
    <SectionMessage appearance="information" title={GUIDE_TITLES[guide.kind]}>
      <Text weight="bold">{guide.fix}</Text>
      <Text>
        {proven
          ? `Fixed ${plural(guide.fixedCount, 'similar ticket')}${guide.fixedBy ? `, most often by ${guide.fixedBy}` : ''}.`
          : `Recorded on ${plural(guide.fixedCount, 'similar ticket')}. The fix is not verified yet.`}
      </Text>
      {guide.fixTickets.length > 0 && (
        <Text>
          {'See '}
          {guide.fixTickets.map((t, i) => (
            <React.Fragment key={t.key}>
              {i > 0 ? ', ' : ''}
              {ticketLink(t.key, t.url)}
            </React.Fragment>
          ))}
          .
        </Text>
      )}
      {guide.sameFirmware && (
        <Text>Your display has the same model and firmware as those tickets.</Text>
      )}
    </SectionMessage>
  );
};

const ListCard = ({ guide, items, appearance }) => (
  <SectionMessage appearance={appearance} title={GUIDE_TITLES[guide.kind]}>
    <List type="unordered">
      {items.map((item) => (
        <ListItem key={item}>{item}</ListItem>
      ))}
    </List>
  </SectionMessage>
);

/** 처리 단계 미리보기: 아직 올리기 전이므로 첫 단계만 현재로 표시합니다. */
const progressItems = (route) =>
  PROGRESS_STEPS.map((step, i) => ({
    id: step,
    label: step === 'Assigned' && route.teamName ? `Assigned to ${route.teamName}` : step,
    percentageComplete: 0,
    status: i === 0 ? 'current' : 'unvisited',
  }));

const Progress = ({ route }) => {
  // 기존 티켓에 합류하면 그 티켓의 담당과 상태를 그대로 따르므로 새 처리 단계를 보여 주지 않습니다.
  if (route.decision === 'add' && route.duplicateKey) {
    return (
      <Stack space="space.100">
        <Text>
          Your report joins {ticketLink(route.duplicateKey, route.duplicateUrl)}
          {route.duplicateStatus ? ` (${route.duplicateStatus})` : ''}. It keeps its current owner.
        </Text>
        {route.otherOpenCount > 0 && (
          <Text>
            {`${plural(route.otherOpenCount, 'other similar ticket')} ${route.otherOpenCount === 1 ? 'is' : 'are'} open too.`}
          </Text>
        )}
      </Stack>
    );
  }
  return (
    <Stack space="space.100">
      <ProgressTracker label="How your report is handled" items={progressItems(route)} />
      <Text>{route.text}.</Text>
      <Text>
        {route.teamName
          ? `It goes to ${route.teamName}${route.assigneeName ? `, most likely to ${route.assigneeName}` : ''}.`
          : 'No team is linked to this project yet.'}
      </Text>
    </Stack>
  );
};

export const GateGuide = ({ guide }) => (
  <Stack space="space.200">
    <GateProblems problems={guide.problems} />
    {(guide.kind === GUIDE_KIND.PROVEN || guide.kind === GUIDE_KIND.FIXED) && (
      <FixCard guide={guide} />
    )}
    {guide.kind === GUIDE_KIND.CHECKS && (
      <ListCard guide={guide} items={guide.checks} appearance="information" />
    )}
    {guide.kind === GUIDE_KIND.NEED_INFO && (
      <ListCard guide={guide} items={guide.hints} appearance="warning" />
    )}
    {guide.kind === GUIDE_KIND.NORMAL && <Text>{GUIDE_TITLES[GUIDE_KIND.NORMAL]}.</Text>}
    {guide.kind !== GUIDE_KIND.NORMAL && (
      <Stack space="space.100">
        <Heading as="h4">
          {guide.kind === GUIDE_KIND.NEED_INFO ? 'After you add it' : 'If it still happens'}
        </Heading>
        <Progress route={guide.route} />
      </Stack>
    )}
  </Stack>
);
