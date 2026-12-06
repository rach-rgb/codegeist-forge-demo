import React from 'react';
import { Inline, Link, Lozenge, SectionMessage, Stack, Text } from '@forge/react';

/**
 * 판정 게이트의 "알려진 원인": 같은 단계에서 원인이 확정된 티켓을 원인별로 묶어 보여줍니다.
 * 데이터는 flows/knowledge 의 findKnownCauses 가 만듭니다.
 */

const keyLink = (key, url) =>
  url ? (
    <Link key={key} href={url} openNewTab>
      {key}
    </Link>
  ) : (
    key
  );

const fixedByText = (people) =>
  people
    .map(
      (p) =>
        `${p.name} (${p.count})${typeof p.hdmiLoad === 'number' ? `, owns ${p.hdmiLoad} HDMI ticket(s) now` : ''}`,
    )
    .join('; ');

const CauseCard = ({ item }) => (
  <Stack space="space.050">
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={item.verified ? 'success' : 'default'}>{item.categoryLabel}</Lozenge>
      <Text weight="bold">
        {keyLink(item.causeKey, item.causeUrl)} {item.title}
      </Text>
    </Inline>
    <Text>
      {`${item.cases} ticket(s) · ${item.verified} with a verified fix`}
      {item.sameRule ? ' · same rule' : ''}
      {item.matches.length ? ` · ${item.matches.join(', ')}` : ''}
    </Text>
    <Text>Fix: {item.countermeasure}</Text>
    {(item.models.length > 0 || item.customers.length > 0) && (
      <Text>
        {item.models.length ? `Models: ${item.models.join(', ')}` : ''}
        {item.models.length && item.customers.length ? ' · ' : ''}
        {item.customers.length ? `Customers: ${item.customers.join(', ')}` : ''}
      </Text>
    )}
    {item.firmware && (
      <Text>
        {`${item.firmware.count} of ${item.firmware.of} tickets on sink firmware ${item.firmware.value}`}
        {item.firmware.sinks.length ? ` (${item.firmware.sinks.join(', ')})` : ''}
      </Text>
    )}
    {item.sameFirmware && (
      <SectionMessage appearance="warning">
        <Text>
          This display runs the same model and firmware as most tickets with this cause. Check this
          cause first.
        </Text>
      </SectionMessage>
    )}
    {item.fixedBy.length > 0 && <Text>Fixed before by: {fixedByText(item.fixedBy)}</Text>}
    <Text>
      Tickets:{' '}
      {item.caseLinks.map((c, i) => (
        <React.Fragment key={c.key}>
          {i > 0 ? ', ' : ''}
          {keyLink(c.key, c.url)}
        </React.Fragment>
      ))}
    </Text>
  </Stack>
);

export const KnownCauses = ({ knownCauses }) => {
  if (!knownCauses) return null;
  if (knownCauses.note) return <Text>{knownCauses.note}</Text>;
  if (!knownCauses.items.length) {
    return (
      <Text>
        No confirmed root cause for this stage yet. Record one in the HDMI Analysis panel of a
        resolved ticket.
      </Text>
    );
  }
  return (
    <Stack space="space.150">
      <Text weight="bold">
        {`Known causes for this symptom: ${knownCauses.causes} cause(s) from ${knownCauses.cases} ticket(s)`}
        {knownCauses.causes > knownCauses.items.length
          ? ` (closest ${knownCauses.items.length} shown)`
          : ''}
        {knownCauses.more ? ', latest tickets only' : ''}
      </Text>
      {knownCauses.items.map((item) => (
        <CauseCard key={item.causeKey} item={item} />
      ))}
    </Stack>
  );
};
