import { BoardScreen } from '@/components/BoardScreen'

export default async function BoardPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params
  return <BoardScreen workspaceId={workspaceId} />
}
