"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";

interface BlogRow {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  content: string;
  coverImage: string | null;
  authorName: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  publishedAt: string | null;
  createdAt: string;
}

const LOCAL_COVERS = [
  { value: "/images/hero-sanctuary.jpg", label: "Sanctuary Nave Architecture" },
  { value: "/images/liturgy-altar.jpg", label: "Altar Candles & Linen" },
  { value: "/images/parish-courtyard.jpg", label: "Cloister & Courtyard" },
  { value: "/images/chapel-evening.jpg", label: "Candlelit Evening Chapel" },
] as const;

const BLOGS_CACHE_KEY = "admin:blogs";

export default function AdminBlogsPage() {
  const router = useRouter();
  const toast = useToast();
  const initialCached = getCached<BlogRow[]>(BLOGS_CACHE_KEY);

  const [posts, setPosts] = useState<BlogRow[]>(() => initialCached ?? []);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("PARISH_NEWS");
  const [authorName, setAuthorName] = useState("Parish Editorial Desk");
  const [coverImage, setCoverImage] = useState("/images/hero-sanctuary.jpg");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [status, setStatus] = useState<"PUBLISHED" | "DRAFT">("PUBLISHED");

  const [createError, setCreateError] = useState<string | null>(null);
  const [createNotice, setCreateNotice] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [listNotice, setListNotice] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);

  // Edit modal state
  const [editingPost, setEditingPost] = useState<BlogRow | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAuthor, setEditAuthor] = useState("");
  const [editCategory, setEditCategory] = useState("PARISH_NEWS");
  const [editCover, setEditCover] = useState("/images/hero-sanctuary.jpg");
  const [editStatus, setEditStatus] = useState<"DRAFT" | "PUBLISHED" | "ARCHIVED">("PUBLISHED");
  const [editExcerpt, setEditExcerpt] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // ConfirmDialog state (Unpublish / Archive / Delete)
  const [confirmState, setConfirmState] = useState<
    | { kind: "UNPUBLISH"; post: BlogRow }
    | { kind: "ARCHIVE"; post: BlogRow }
    | { kind: "DELETE"; post: BlogRow }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (getCached<BlogRow[]>(BLOGS_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/blogs");
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        setListError(errJson.error ?? "Failed to load parish journal entries");
        return;
      }
      const json = (await res.json()) as { posts: BlogRow[] };
      const list = json.posts ?? [];
      setCached(BLOGS_CACHE_KEY, list);
      setPosts(list);
    } catch {
      setListError("Network error while loading parish journal entries");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!editingPost) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editBusy) {
        setEditingPost(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingPost, editBusy]);

  async function createPost(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setCreateError(null);
    setCreateNotice(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/blogs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          authorName,
          coverImage,
          excerpt,
          content,
          status,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to publish blog entry";
        setCreateError(msg);
        toast.error(msg);
        return;
      }
      setTitle("");
      setExcerpt("");
      setContent("");
      const msg = status === "PUBLISHED" ? "Parish journal entry published." : "Draft saved.";
      setCreateNotice(msg);
      toast.success(msg);
      await load();
    } catch {
      const msg = "Network error while saving journal entry";
      setCreateError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function publishDirect(id: string) {
    if (rowBusyId) return;
    setListError(null);
    setListNotice(null);
    setRowBusyId(id);
    try {
      const res = await fetch(`/api/admin/blogs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to publish journal entry";
        setListError(msg);
        toast.error(msg);
        return;
      }
      const msg = "Journal entry published.";
      setListNotice(msg);
      toast.success(msg);
      await load();
    } catch {
      const msg = "Network error while publishing journal entry";
      setListError(msg);
      toast.error(msg);
    } finally {
      setRowBusyId(null);
    }
  }

  function openEditModal(post: BlogRow) {
    setEditTitle(post.title);
    setEditAuthor(post.authorName);
    setEditCategory(post.category);
    setEditCover(post.coverImage || "/images/hero-sanctuary.jpg");
    setEditStatus(post.status);
    setEditExcerpt(post.excerpt);
    setEditContent(post.content);
    setEditError(null);
    setEditingPost(post);
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPost || editBusy) return;
    setEditBusy(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/admin/blogs/${editingPost.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle,
          authorName: editAuthor,
          category: editCategory,
          coverImage: editCover,
          status: editStatus,
          excerpt: editExcerpt,
          content: editContent,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(data.error ?? "Failed to update journal entry");
        return;
      }
      setEditingPost(null);
      setListError(null);
      const msg = "Journal entry updated.";
      setListNotice(msg);
      toast.success(msg);
      await load();
    } catch {
      const msg = "Network error while updating journal entry";
      setEditError(msg);
      toast.error(msg);
    } finally {
      setEditBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmState || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      let res: Response;
      let msg = "";

      if (confirmState.kind === "DELETE") {
        res = await fetch(`/api/admin/blogs/${confirmState.post.id}`, {
          method: "DELETE",
        });
        msg = `Journal entry "${confirmState.post.title}" deleted.`;
      } else {
        const nextStatus = confirmState.kind === "UNPUBLISH" ? "DRAFT" : "ARCHIVED";
        res = await fetch(`/api/admin/blogs/${confirmState.post.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        msg = `Journal entry "${confirmState.post.title}" moved to ${nextStatus.toLowerCase()}.`;
      }

      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const errMsg = data.error ?? "Action failed";
        setConfirmError(errMsg);
        toast.error(errMsg);
        return;
      }
      setConfirmState(null);
      setListError(null);
      setListNotice(msg);
      toast.success(msg);
      await load();
    } catch {
      const errMsg = "Network error while updating journal entry";
      setConfirmError(errMsg);
      toast.error(errMsg);
    } finally {
      setConfirmBusy(false);
    }
  }

  let dialogTitle = "";
  let dialogDesc = "";
  let dialogConfirm = "Confirm";

  if (confirmState?.kind === "UNPUBLISH") {
    dialogTitle = "Unpublish Journal Entry";
    dialogDesc = `Move "${confirmState.post.title}" back to DRAFT? It will no longer appear on the public /blogs page.`;
    dialogConfirm = "Confirm Unpublish";
  } else if (confirmState?.kind === "ARCHIVE") {
    dialogTitle = "Archive Journal Entry";
    dialogDesc = `Archive "${confirmState.post.title}"? This removes the article from the public Parish Journal.`;
    dialogConfirm = "Confirm Archive";
  } else if (confirmState?.kind === "DELETE") {
    dialogTitle = "Delete Journal Entry";
    dialogDesc = `Permanently delete "${confirmState.post.title}" from the database? This cannot be undone.`;
    dialogConfirm = "Confirm Deletion";
  }

  return (
    <div className="space-y-8">
      <Card
        eyebrow="Parish Communications"
        title="Publish Parish Journal Entry"
        subtitle="Write parish reflections, homilies, or ministry dispatches. Published posts appear on the Blogs page and Homepage."
      >
        <form onSubmit={createPost} className="space-y-5 text-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="blog-title" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Article Title
              </label>
              <input
                id="blog-title"
                type="text"
                required
                minLength={3}
                placeholder="Sunday Reflection or Parish Update"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>

            <div>
              <label htmlFor="blog-author" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Author / Ministry Byline
              </label>
              <input
                id="blog-author"
                type="text"
                required
                minLength={2}
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="blog-category" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Category
              </label>
              <select
                id="blog-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                <option value="PARISH_NEWS">Parish News</option>
                <option value="HOMILY">Homily &amp; Reflection</option>
                <option value="MINISTRY_STORY">Ministry Story</option>
                <option value="FORMATION">Faith Formation</option>
                <option value="ANNOUNCEMENT">Announcement</option>
              </select>
            </div>

            <div>
              <label htmlFor="blog-cover" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Cover Photography (Offline Local)
              </label>
              <select
                id="blog-cover"
                value={coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                {LOCAL_COVERS.map((cov) => (
                  <option key={cov.value} value={cov.value}>
                    {cov.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="blog-status" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Publish State
              </label>
              <select
                id="blog-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as "PUBLISHED" | "DRAFT")}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                <option value="PUBLISHED">Publish Immediately</option>
                <option value="DRAFT">Save as Draft</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="blog-excerpt" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Short Excerpt
            </label>
            <textarea
              id="blog-excerpt"
              required
              minLength={10}
              rows={2}
              placeholder="One- or two-sentence summary shown on the Parish Journal index."
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          <div>
            <label htmlFor="blog-content" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Article Body (separate paragraphs with a blank line)
            </label>
            <textarea
              id="blog-content"
              required
              minLength={20}
              rows={6}
              placeholder="Write the full parish article or homily text here..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          {createError && (
            <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
              {createError}
            </p>
          )}
          {createNotice && (
            <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
              {createNotice}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-umber px-6 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Spinner className="h-3.5 w-3.5" />
                <span>Saving...</span>
              </>
            ) : status === "PUBLISHED" ? (
              "Publish Entry"
            ) : (
              "Save Draft"
            )}
          </button>
        </form>
      </Card>

      <Card
        eyebrow="Published & Drafts"
        title="Parish Journal Articles"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {listError && (
          <p role="alert" className="mb-4 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
            {listError}
          </p>
        )}
        {listNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
            {listNotice}
          </p>
        )}
        {loading ? (
          <SectionLoader label="Loading parish journal entries..." rows={4} />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-3 pr-4 font-semibold">Title</th>
                <th className="py-3 pr-4 font-semibold">Category</th>
                <th className="py-3 pr-4 font-semibold">Author</th>
                <th className="py-3 pr-4 font-semibold">Status</th>
                <th className="py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {posts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-muted-stone">
                    No journal entries yet.
                  </td>
                </tr>
              ) : (
                posts.map((post) => {
                  const busy = rowBusyId === post.id;
                  return (
                    <tr key={post.id} className="transition-colors hover:bg-limestone">
                      <td className="py-3 pr-4 font-medium text-ink">
                        <div>{post.title}</div>
                        <div className="mt-0.5 text-[11px] text-muted-stone">/blogs/{post.slug}</div>
                      </td>
                      <td className="py-3 pr-4 text-muted-stone">{post.category}</td>
                      <td className="py-3 pr-4 text-ink-secondary">{post.authorName}</td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={post.status} />
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-2">
                          {post.status === "PUBLISHED" && (
                            <Link
                              href={`/blogs/${post.slug}`}
                              target="_blank"
                              className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-umber transition-colors hover:bg-travertine"
                            >
                              View
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(post)}
                            className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink hover:bg-travertine"
                          >
                            Edit
                          </button>
                          {post.status !== "PUBLISHED" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void publishDirect(post.id)}
                              className="inline-flex min-h-6 items-center gap-1.5 whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90 disabled:opacity-60"
                            >
                              {busy ? (
                                <>
                                  <Spinner className="h-3 w-3" />
                                  <span>Publishing...</span>
                                </>
                              ) : (
                                "Publish"
                              )}
                            </button>
                          )}
                          {post.status === "PUBLISHED" && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmState({ kind: "UNPUBLISH", post });
                              }}
                              className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-brass-deep px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                            >
                              Unpublish
                            </button>
                          )}
                          {post.status !== "ARCHIVED" && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmState({ kind: "ARCHIVE", post });
                              }}
                              className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-ink-secondary px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                            >
                              Archive
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmError(null);
                              setConfirmState({ kind: "DELETE", post });
                            }}
                            className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3 py-1 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        )}
      </Card>

      {editingPost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editBusy) setEditingPost(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-blog-title-heading"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-blog-title-heading" className="font-serif text-xl font-normal text-ink">
              Edit Parish Journal Entry
            </h2>
            <form onSubmit={submitEdit} className="mt-5 space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-blog-title" className="mb-1 block text-xs font-medium text-ink">
                    Article Title
                  </label>
                  <input
                    id="edit-blog-title"
                    type="text"
                    required
                    minLength={3}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="edit-blog-author" className="mb-1 block text-xs font-medium text-ink">
                    Author Byline
                  </label>
                  <input
                    id="edit-blog-author"
                    type="text"
                    required
                    minLength={2}
                    value={editAuthor}
                    onChange={(e) => setEditAuthor(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="edit-blog-category" className="mb-1 block text-xs font-medium text-ink">
                    Category
                  </label>
                  <select
                    id="edit-blog-category"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2"
                  >
                    <option value="PARISH_NEWS">Parish News</option>
                    <option value="HOMILY">Homily &amp; Reflection</option>
                    <option value="MINISTRY_STORY">Ministry Story</option>
                    <option value="FORMATION">Faith Formation</option>
                    <option value="ANNOUNCEMENT">Announcement</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-blog-cover" className="mb-1 block text-xs font-medium text-ink">
                    Cover Image
                  </label>
                  <select
                    id="edit-blog-cover"
                    value={editCover}
                    onChange={(e) => setEditCover(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2"
                  >
                    {LOCAL_COVERS.map((cov) => (
                      <option key={cov.value} value={cov.value}>
                        {cov.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-blog-status" className="mb-1 block text-xs font-medium text-ink">
                    Status
                  </label>
                  <select
                    id="edit-blog-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as "DRAFT" | "PUBLISHED" | "ARCHIVED")}
                    className="w-full rounded-xl border px-3.5 py-2"
                  >
                    <option value="PUBLISHED">PUBLISHED</option>
                    <option value="DRAFT">DRAFT</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="edit-blog-excerpt" className="mb-1 block text-xs font-medium text-ink">
                  Short Excerpt
                </label>
                <textarea
                  id="edit-blog-excerpt"
                  rows={2}
                  required
                  minLength={10}
                  value={editExcerpt}
                  onChange={(e) => setEditExcerpt(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-blog-content" className="mb-1 block text-xs font-medium text-ink">
                  Article Body
                </label>
                <textarea
                  id="edit-blog-content"
                  rows={6}
                  required
                  minLength={20}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              {editError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {editError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editBusy}
                  onClick={() => setEditingPost(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {editBusy ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    "Save Article"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState !== null}
        title={dialogTitle}
        description={dialogDesc}
        confirmLabel={dialogConfirm}
        tone="danger"
        busy={confirmBusy}
        error={confirmError}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
        onConfirm={executeConfirm}
      />
    </div>
  );
}
