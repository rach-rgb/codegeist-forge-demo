import React from 'react';
import {
  CodeBlock,
  Label,
  Link,
  List,
  ListItem,
  SectionMessage,
  Select,
  Stack,
  Text,
} from '@forge/react';

/**
 * 로그 입력 탭의 내용: PC 리포트 스크립트를 받아 실행하는 순서(`PcLogSteps`)와
 * 내장 샘플 목록(`SamplePicker`).
 */

/** PC 리포트 스크립트 (tools/pc-report). 커밋 고정 주소라 브랜치를 지워도 열립니다. */
const SCRIPT_URL =
  'https://github.com/rach-rgb/codegeist-forge-demo/blob/cb5badf80a38cfa98948102cbfcf579d71d3855e/tools/pc-report/Check-MyPC.ps1';

const RUN_COMMAND = String.raw`powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\Check-MyPC.ps1"`;

export const PcLogSteps = () => (
  <Stack space="space.150">
    <List type="ordered">
      <ListItem>
        <Link href={SCRIPT_URL} openNewTab>
          Open the script on GitHub
        </Link>
        , select Download raw file and keep it in your Downloads folder.
      </ListItem>
      <ListItem>
        On the PC connected to the display, open PowerShell from the Start menu, paste this command
        and press Enter.
      </ListItem>
      <ListItem>Paste the report below and select Analyze.</ListItem>
    </List>
    <CodeBlock language="powershell" text={RUN_COMMAND} shouldWrapLongLines />
    <SectionMessage appearance="information" title="Is this command safe?">
      <List type="unordered">
        <ListItem>
          Bypass lets this one script run this one time. Your PowerShell settings do not change.
        </ListItem>
        <ListItem>
          The script only reads your PC model, Windows version, graphics card and driver, the
          display details (serial number removed) and recent sleep and display driver events.
        </ListItem>
        <ListItem>
          It installs nothing, needs no administrator rights and sends nothing over the network. It
          copies the report to your clipboard and saves it as hdmi-report.txt next to the script.
        </ListItem>
        <ListItem>The script is plain text, so you can read it before you run it.</ListItem>
      </List>
    </SectionMessage>
  </Stack>
);

export const SamplePicker = ({ samples, choice, onPickSample }) => {
  const options = samples.map((s) => ({ label: s.title, value: s.id }));
  return (
    <Stack space="space.050">
      <Label labelFor="log-sample">Symptom</Label>
      <Select
        inputId="log-sample"
        placeholder="Choose a symptom"
        options={options}
        value={options.find((o) => o.value === choice) ?? null}
        onChange={(option) => {
          if (option) onPickSample(samples.find((s) => s.id === option.value));
        }}
      />
      <Text>Sample logs are simulated.</Text>
    </Stack>
  );
};
