import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { DateRange } from '../../shared/store/period';

/** Opens the system share sheet with the statement as a file. */
export async function shareStatement(csv: string, { start, end }: DateRange, dialogTitle: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  const file = new File(Paths.cache, `fnix-statement-${start}_${end}.csv`);
  file.create({ overwrite: true });
  file.write(csv);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle });
}
