import React from 'react';
import { Link, Select, Stack, Text } from '@forge/react';
import { PC_LOG } from './constant/logSource';

/** 로그 선택 목록: 내장 샘플과 "내 PC 로그 붙여넣기". PC 로그를 고르면 수집 프로그램 받는 법과 쓰는 법을 보여 줍니다. */

/** Windows 수집 프로그램 (tools/hdmi-collector). GitHub Releases 의 최신 버전을 받습니다. */
const COLLECTOR_DOWNLOAD_URL =
  'https://github.com/rach-rgb/codegeist-forge-demo/releases/latest/download/hdmi-collector.exe';
const PC_LOG_LABEL = 'Paste my PC log';

const PcLogSteps = () => (
  <Stack space="space.050">
    <Text>
      1.{' '}
      <Link href={COLLECTOR_DOWNLOAD_URL} openNewTab>
        Download the PC report tool
      </Link>{' '}
      (Windows) and run it on the PC connected to the display. If Windows warns about an unknown
      app, choose More info, then Run anyway.
    </Text>
    <Text>
      2. It reads the display details and recent display events on that PC and copies a report.
      Nothing is installed or changed.
    </Text>
    <Text>3. Paste the report below and click Analyze.</Text>
    <Text>
      Windows does not record hot-plug, display data reads, link training, HDCP or when video turns
      off, so those steps are left out of the analysis.
    </Text>
  </Stack>
);

export const LogSource = ({ samples, choice, onPickSample, onPickPcLog }) => {
  const options = [
    ...samples.map((s) => ({ label: `${s.title} · ${s.kind}`, value: s.id })),
    { label: PC_LOG_LABEL, value: PC_LOG },
  ];
  return (
    <Stack space="space.100">
      <Select
        placeholder="Choose a sample or paste your PC log"
        options={options}
        value={options.find((o) => o.value === choice) ?? null}
        onChange={(option) => {
          if (!option) return;
          if (option.value === PC_LOG) onPickPcLog();
          else onPickSample(samples.find((s) => s.id === option.value));
        }}
      />
      {choice === PC_LOG && <PcLogSteps />}
    </Stack>
  );
};
