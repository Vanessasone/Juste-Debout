import { BrasilTickets } from '@/components/BrasilTickets';
import { LanguagePicker } from '@/components/LanguagePicker';
import { PageHeader, Screen } from '@/components/ui';

export default function Brasil() {
  return (
    <Screen>
      <LanguagePicker />
      <PageHeader title="World Tour" />
      <BrasilTickets details />
    </Screen>
  );
}
