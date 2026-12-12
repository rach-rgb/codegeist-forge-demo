import React from 'react';
import {
  Button,
  Inline,
  Label,
  Link,
  List,
  ListItem,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
} from '@forge/react';
import { PC_LOG } from './constant/logSource';

/**
 * 로그 입력 위쪽: "내 PC 확인"(Windows 전용)을 맨 위 강조 버튼으로, 내장 샘플은 그 아래 목록으로 둡니다.
 * PC 로그를 고르면 수집 프로그램 받는 법과 쓰는 순서를 보여 줍니다.
 */

/** Windows 수집 프로그램 (tools/hdmi-collector). GitHub Releases 의 최신 버전을 받습니다. */
const COLLECTOR_DOWNLOAD_URL =
  'https://github.com/rach-rgb/codegeist-forge-demo/releases/latest/download/hdmi-collector.exe';

const PcLogSteps = () => (
  <SectionMessage appearance="information" title="How Check my PC works">
    <List type="ordered">
      <ListItem>
        <Link href={COLLECTOR_DOWNLOAD_URL} openNewTab>
          Download the PC report tool
        </Link>{' '}
        and run it on the PC connected to the display. If Windows warns about an unknown app, select
        More info, then Run anyway.
      </ListItem>
      <ListItem>
        It reads your PC model, Windows version, graphics card and driver, the display details and
        recent sleep and display driver events, copies them as a report and saves the same text next
        to the tool. It installs and changes nothing else.
      </ListItem>
      <ListItem>
        Paste the report below and select Analyze. A ticket you create keeps these details.
      </ListItem>
    </List>
  </SectionMessage>
);

export const LogSource = ({ samples, choice, onPickSample, onPickPcLog }) => {
  const options = samples.map((s) => ({ label: s.title, value: s.id }));
  return (
    <Stack space="space.150">
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Button appearance="discovery" spacing="default" onClick={onPickPcLog}>
            Check my PC
          </Button>
          <Lozenge appearance="new" isBold>
            Windows only
          </Lozenge>
        </Inline>
        {choice === PC_LOG && <PcLogSteps />}
      </Stack>
      <Stack space="space.050">
        <Label labelFor="log-sample">Or try a sample (simulated)</Label>
        <Select
          inputId="log-sample"
          placeholder="Choose a sample"
          options={options}
          value={options.find((o) => o.value === choice) ?? null}
          onChange={(option) => {
            if (option) onPickSample(samples.find((s) => s.id === option.value));
          }}
        />
      </Stack>
    </Stack>
  );
};
