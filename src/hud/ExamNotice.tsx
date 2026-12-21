import type { SaveIssue } from '../shared/phase2-types';
export function ExamNotice({ issue, en }: { issue: SaveIssue; en: boolean }) {
  if (!issue) return null;
  return (
    <p role="alert" class="dc-warn">
      {issue === 'changed'
        ? en
          ? 'Save changed in another tab. Your pass is kept here. Export before reloading.'
          : '다른 탭에서 저장이 변경됐습니다. 이 탭에 합격을 유지합니다. 새로고침 전에 백업하세요.'
        : en
          ? 'Pass kept in this tab only. Export a backup before closing.'
          : '합격을 이 탭에만 유지합니다. 닫기 전에 백업을 내보내세요.'}
    </p>
  );
}
