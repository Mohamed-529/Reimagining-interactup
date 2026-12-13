import { useEffect, useRef, useState } from 'react';
import { organisations, type Brief, type Receipt, type Submission } from './types';
import { useWrite } from './data';

const requested = new URLSearchParams(location.search).get('type');
const initial = organisations.find((value) => value === requested) ?? 'College';
const suggested: Record<Brief['objective'], Brief['pathway']> = {
  'Build skills': 'Workshop',
  'Engage a campus': 'Campus chapter',
  'Test an idea': 'Research',
  'Find talent': 'Competition',
};
export const guidance: Record<Brief['pathway'], string> = {
  'Campus chapter': 'Start with a student group, a faculty contact and an idea for a first meeting.',
  Workshop: 'Describe the skill participants should take away and how long they have to practise.',
  'Live project': 'Outline a real assignment, the supervision available and what the team should deliver.',
  Competition: 'Outline the challenge, who can enter and how you would like to assess entries.',
  Research: 'Describe the question and the audience. Keep personal participant data out of the brief.',
};
const emptyBrief: Brief = {
  organisation_type: initial,
  organisation: '',
  objective: 'Build skills',
  pathway: 'Workshop',
  audience: '',
  region: '',
  requirements: '',
  contact: '',
  email: '',
};
export function useBrief() {
  const [step, setStep] = useState(0);
  const [brief, setBrief] = useState<Brief>(emptyBrief);
  const write = useWrite<Receipt>();
  const heading = useRef<HTMLHeadingElement>(null);
  const interacted = useRef(false);
  useEffect(() => {
    if (interacted.current) heading.current?.focus();
  }, [step, write.result]);
  function field<K extends keyof Brief>(key: K) {
    return {
      name: key,
      value: brief[key],
      onChange: ({ target }: { target: { value: string } }) => {
        const value = target.value;
        setBrief((prev) => ({
          ...prev,
          [key]: value,
          ...(key === 'objective' ? { pathway: suggested[value as Brief['objective']] } : {}),
        }));
      },
    };
  }
  function advance(form: HTMLFormElement) {
    interacted.current = true;
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    const fields = new FormData(form);
    const payload: Brief & Submission = {
      ...brief,
      consent: fields.has('consent'),
      website: fields.get('website') as string,
    };
    void write.send('/enquiries', payload);
  }
  return {
    step,
    field,
    heading,
    write,
    brief,
    back: () => {
      setStep(step - 1);
    },
    advance,
  };
}
