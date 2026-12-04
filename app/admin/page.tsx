import { isAdminAuthenticated } from "@/lib/auth/admin"
import { getContainers } from "@/lib/db/cosmos"
import { AdminPanel } from "./admin-panel"

export const dynamic = "force-dynamic"

async function getDbStats() {
  const { boxes, ballots, voters, committee } = await getContainers()

  const count = async (container: typeof boxes) => {
    const { resources } = await container.items
      .query<number>("SELECT VALUE COUNT(1) FROM c")
      .fetchAll()
    return resources[0] ?? 0
  }

  const [boxesCount, ballotsCount, votersCount, committeeCount] =
    await Promise.all([
      count(boxes),
      count(ballots),
      count(voters),
      count(committee),
    ])

  return { boxesCount, ballotsCount, votersCount, committeeCount }
}

export default async function AdminPage() {
  const authenticated = await isAdminAuthenticated()
  const stats = authenticated ? await getDbStats() : null

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <AdminPanel authenticated={authenticated} stats={stats} />
    </main>
  )
}
