import { Link } from 'react-router-dom';
import {
  DirectInbox,
  Gallery,
  Messages2,
  ShieldTick,
} from 'iconsax-react';
import { useAuth } from '../../app/AuthProvider';
import { BrandMark, Spinner } from '../../components/ui';
import { ConversationListPane } from '../../components/chat/ConversationListPane';

/**
 * Messaging workspace — list route.
 *
 * Desktop/tablet: conversation list on the left plus a welcome panel in the
 * centre (the thread route fills that centre + info panel instead). Mobile:
 * the list takes the full viewport.
 */
export default function ChatListScreen() {
  const { uid, user, loading } = useAuth();

  if (loading || !uid) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <Spinner size={28} />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 overflow-hidden bg-background">
      <ConversationListPane
        uid={uid}
        className="w-full shrink-0 border-r border-border tablet:w-[352px] desktop:w-[380px]"
      />

      <section className="hidden min-h-0 min-w-0 flex-1 flex-col items-center justify-center bg-neutralbg px-8 text-center tablet:flex">
        <div className="flex max-w-[420px] flex-col items-center gap-3">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-surface text-primary shadow-card">
            <Messages2 size={28} variant="Bold" />
          </span>
          <BrandMark size={30} />
          <h1 className="text-title text-textprimary">
            Welcome{user?.name ? `, ${user.name.split(' ')[0]}` : ''}
          </h1>
          <p className="text-body text-textmuted">
            Select a conversation to pick up where you left off, or start a new chat with someone
            you met at an event.
          </p>
          <div className="mt-2 grid w-full grid-cols-3 gap-2">
            <div className="flex flex-col items-center gap-1 rounded-base border border-border bg-surface px-2 py-3">
              <Gallery size={19} className="text-primary" />
              <span className="text-[11px] font-semibold text-textprimary">Photos &amp; video</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-base border border-border bg-surface px-2 py-3">
              <DirectInbox size={19} className="text-primary" />
              <span className="text-[11px] font-semibold text-textprimary">Secure documents</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-base border border-border bg-surface px-2 py-3">
              <ShieldTick size={19} className="text-primary" />
              <span className="text-[11px] font-semibold text-textprimary">Private chats</span>
            </div>
          </div>
          <Link
            to="/explore"
            className="mt-2 inline-flex h-10 items-center rounded-base border border-border bg-surface px-4 text-button text-primary transition-colors duration-200 hover:border-primary"
          >
            Explore events
          </Link>
        </div>
      </section>
    </div>
  );
}
