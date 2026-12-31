import React from 'react'
import { PlusIcon } from 'lucide-react'

import { AppShell, Button, MascotCard, PageHeader, type ScreenProps } from '../../shared/kit'

type Props = Partial<typeof args> & ScreenProps

export default function Friends(props: Props) {
  const { heading, body, onNavigate } = { ...args, ...props }
  return (
    <AppShell route="/friends" onNavigate={onNavigate}>
      <PageHeader title="Friends" />
      <MascotCard
        title={heading}
        body={body}
        action={
          <Button icon={PlusIcon} onClick={() => onNavigate?.('/lists', { startNew: true })}>
            New shared list
          </Button>
        }
      />
    </AppShell>
  )
}

export const args = {
  heading: 'No friends here yet',
  body: 'Share a list with someone and Sera bot will keep them here, ready for the next one.',
}

export const argTypes = {
  heading: { control: 'text' },
  body: { control: 'text' },
}
