import type { UserRole } from '@/types/auth';
import { parseSections } from './HelpMarkdown';

export type HelpLang = 'vi' | 'en';

const FILES = import.meta.glob<string>('../../help/*/*.md', { query: '?raw', import: 'default', eager: true });

/** Các luồng thao tác của một vai trò theo ngôn ngữ (src/help/{vi,en}/<vai trò>.md). */
export const helpSections = (lang: HelpLang, role: UserRole) => parseSections(FILES[`../../help/${lang}/${role.toLowerCase()}.md`] ?? '');
