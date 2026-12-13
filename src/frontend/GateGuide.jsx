import React from 'react';
import { Heading, Link, List, ListItem, SectionMessage, Stack, Text } from '@forge/react';
import { GateProblems } from './GateProblems';
import { GUIDE_KIND, GUIDE_TITLES } from '../core/constant/gateGuide';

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

const RouteText = ({ route }) => {
  // 기존 티켓에 합류하면 그 티켓의 담당과 상태를 그대로 따르므로 팀 배정 문구를 쓰지 않습니다.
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
    <Text>
      {route.teamName
        ? `A new ticket will be opened and assigned to ${route.teamName}${route.assigneeName ? `, most likely to ${route.assigneeName}` : ''}.`
        : 'A new ticket will be opened. No team is linked to this project yet.'}
    </Text>
  );
};

export const GateGuide = ({ guide }) => (
  <Stack space="space.200">
    <GateProblems problems={guide.problems} />
    {(guide.kind === GUIDE_KIND.PROVEN || guide.kind === GUIDE_KIND.FIXED) && (
      <FixCard guide={guide} />
    )}
    {guide.kind === GUIDE_KIND.NO_FIX && <Text>{GUIDE_TITLES[GUIDE_KIND.NO_FIX]}.</Text>}
    {guide.kind === GUIDE_KIND.NEED_INFO && (
      <ListCard guide={guide} items={guide.hints} appearance="warning" />
    )}
    {guide.kind === GUIDE_KIND.NORMAL && <Text>{GUIDE_TITLES[GUIDE_KIND.NORMAL]}.</Text>}
    {guide.kind !== GUIDE_KIND.NORMAL && guide.kind !== GUIDE_KIND.NEED_INFO && (
      <Stack space="space.100">
        <Heading as="h4">If it still happens</Heading>
        <RouteText route={guide.route} />
      </Stack>
    )}
  </Stack>
);
