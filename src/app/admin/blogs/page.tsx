"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  FormAlert,
  FormField,
  FormModal,
  Input,
  Select,
  Textarea,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, invalidateCache, setCached } from "@/lib/client-cache";
import {
  type FieldErrors,
  focusFirstInvalidField,
  omitFieldError,
  parseApiFormError,
} from "@/lib/form-validation";

type BlogField = "title" | "authorName" | "category" | "coverImage" | "status" | "excerpt" | "content";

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
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canManageBlogs = sessionUser ? hasCapability(sessionUser.role, "blogs:manage") : false;
  const initialCached = canManageBlogs ? getCached<BlogRow[]>(BLOGS_CACHE_KEY) : undefined;

  const [posts, setPosts] = useState<BlogRow[]>(() => initialCached ?? []);
  const [loading, setLoading] = useState(canManageBlogs && !initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("PARISH_NEWS");
  const [authorName, setAuthorName] = useState("Parish Editorial Desk");
  const [coverImage, setCoverImage] = useState("/images/hero-sanctuary.jpg");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [status, setStatus] = useState<"PUBLISHED" | "DRAFT">("PUBLISHED");

  const [createError, setCreateError] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<FieldErrors<BlogField>>({});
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
  const [editFieldErrors, setEditFieldErrors] = useState<FieldErrors<BlogField>>({});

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
    if (!canManageBlogs) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setListError(null);
    if (getCached<BlogRow[]>(BLOGS_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/blogs");
      if (res.status === 401) {
        redirectToAdminLogin();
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
  }, [canManageBlogs]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createPost(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const formEl = e.currentTarget;
    setCreateError(null);
    setCreateNotice(null);

    const trimmedTitle = title.trim();
    const trimmedAuthor = authorName.trim();
    const trimmedExcerpt = excerpt.trim();
    const trimmedContent = content.trim();
    const nextErrors: FieldErrors<BlogField> = {};

    if (trimmedTitle.length < 3 || trimmedTitle.length > 200) {
      nextErrors.title = "Article title must be 3 to 200 characters.";
    }
    if (trimmedAuthor.length < 2 || trimmedAuthor.length > 120) {
      nextErrors.authorName = "Author byline must be 2 to 120 characters.";
    }
    if (trimmedExcerpt.length < 10 || trimmedExcerpt.length > 500) {
      nextErrors.excerpt = "Short excerpt must be 10 to 500 characters.";
    }
    if (trimmedContent.length < 20 || trimmedContent.length > 20000) {
      nextErrors.content = "Article body must be 20 to 20,000 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setCreateFieldErrors(nextErrors);
      setCreateError("Please review the highlighted fields below.");
      focusFirstInvalidField(formEl);
      return;
    }

    setCreateFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/blogs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          category,
          authorName: trimmedAuthor,
          coverImage,
          excerpt: trimmedExcerpt,
          content: trimmedContent,
          status,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<BlogField>(data, {
          fallback: "Failed to publish blog entry",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            title: "title",
            authorName: "authorName",
            category: "category",
            coverImage: "coverImage",
            status: "status",
            excerpt: "excerpt",
            content: "content",
          },
        });
        setCreateFieldErrors(parsed.fieldErrors);
        setCreateError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setCreateFieldErrors({});
      setTitle("");
      setExcerpt("");
      setContent("");
      const msg = status === "PUBLISHED" ? "Parish journal entry published." : "Draft saved.";
      setCreateNotice(msg);
      toast.success(msg);
      invalidateCache(BLOGS_CACHE_KEY);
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
        redirectToAdminLogin();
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
      invalidateCache(BLOGS_CACHE_KEY);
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
    setEditCover(post.coverImage ?? "");
    setEditStatus(post.status);
    setEditExcerpt(post.excerpt);
    setEditContent(post.content);
    setEditError(null);
    setEditFieldErrors({});
    setEditingPost(post);
  }

  async function submitEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingPost || editBusy) return;
    const formEl = e.currentTarget;
    setEditError(null);

    const trimmedTitle = editTitle.trim();
    const trimmedAuthor = editAuthor.trim();
    const trimmedExcerpt = editExcerpt.trim();
    const trimmedContent = editContent.trim();
    const nextErrors: FieldErrors<BlogField> = {};

    if (trimmedTitle.length < 3 || trimmedTitle.length > 200) {
      nextErrors.title = "Article title must be 3 to 200 characters.";
    }
    if (trimmedAuthor.length < 2 || trimmedAuthor.length > 120) {
      nextErrors.authorName = "Author byline must be 2 to 120 characters.";
    }
    if (trimmedExcerpt.length < 10 || trimmedExcerpt.length > 500) {
      nextErrors.excerpt = "Short excerpt must be 10 to 500 characters.";
    }
    if (trimmedContent.length < 20 || trimmedContent.length > 20000) {
      nextErrors.content = "Article body must be 20 to 20,000 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setEditFieldErrors(nextErrors);
      setEditError("Please review the highlighted fields below.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditFieldErrors({});
    setEditBusy(true);
    try {
      const res = await fetch(`/api/admin/blogs/${editingPost.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          authorName: trimmedAuthor,
          category: editCategory,
          coverImage: editCover.trim() || null,
          status: editStatus,
          excerpt: trimmedExcerpt,
          content: trimmedContent,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<BlogField>(data, {
          fallback: "Failed to update journal entry",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            title: "title",
            authorName: "authorName",
            category: "category",
            coverImage: "coverImage",
            status: "status",
            excerpt: "excerpt",
            content: "content",
          },
        });
        setEditFieldErrors(parsed.fieldErrors);
        setEditError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setEditFieldErrors({});
      setEditingPost(null);
      setListError(null);
      const msg = "Journal entry updated.";
      setListNotice(msg);
      toast.success(msg);
      invalidateCache(BLOGS_CACHE_KEY);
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
        redirectToAdminLogin();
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
      invalidateCache(BLOGS_CACHE_KEY);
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
    dialogDesc = `Move "${confirmState.post.title}" back to DRAFT? It will no longer appear on the public /bulletins page.`;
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

  if (!canManageBlogs) {
    return (
      <AccessRestrictedCard
        title="Parish Journal & Bulletins"
        message="Your staff role does not include access to the Parish Journal & Bulletins editor."
      />
    );
  }

  return (
    <div className="space-y-8">
      <Card
        eyebrow="Parish Communications"
        title="Publish Parish Journal Entry"
        subtitle="Write parish reflections, homilies, or ministry dispatches. Published posts appear on the Blogs page and Homepage."
      >
        <form onSubmit={createPost} noValidate className="space-y-5 text-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="blog-title"
              label="Article Title"
              required
              charCount={{ current: title.length, max: 200 }}
              error={createFieldErrors.title}
            >
              <Input
                id="blog-title"
                type="text"
                required
                minLength={3}
                maxLength={200}
                placeholder="Sunday Reflection or Parish Update"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "title"));
                }}
                invalid={Boolean(createFieldErrors.title)}
                aria-describedby={getFieldDescribedBy("blog-title", createFieldErrors.title)}
              />
            </FormField>

            <FormField
              id="blog-author"
              label="Author / Ministry Byline"
              required
              error={createFieldErrors.authorName}
            >
              <Input
                id="blog-author"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={authorName}
                onChange={(e) => {
                  setAuthorName(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "authorName"));
                }}
                invalid={Boolean(createFieldErrors.authorName)}
                aria-describedby={getFieldDescribedBy(
                  "blog-author",
                  createFieldErrors.authorName
                )}
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField id="blog-category" label="Category">
              <Select
                id="blog-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="PARISH_NEWS">Parish News</option>
                <option value="HOMILY">Homily &amp; Reflection</option>
                <option value="MINISTRY_STORY">Ministry Story</option>
                <option value="FORMATION">Faith Formation</option>
                <option value="ANNOUNCEMENT">Announcement</option>
              </Select>
            </FormField>

            <FormField id="blog-cover" label="Cover Photography (Offline Local)">
              <Select
                id="blog-cover"
                value={coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
              >
                {LOCAL_COVERS.map((cov) => (
                  <option key={cov.value} value={cov.value}>
                    {cov.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField id="blog-status" label="Publish State" className="sm:col-span-2 lg:col-span-1">
              <Select
                id="blog-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as "PUBLISHED" | "DRAFT")}
              >
                <option value="PUBLISHED">Publish Immediately</option>
                <option value="DRAFT">Save as Draft</option>
              </Select>
            </FormField>
          </div>

          <FormField
            id="blog-excerpt"
            label="Short Excerpt"
            required
            charCount={{ current: excerpt.length, max: 500 }}
            error={createFieldErrors.excerpt}
          >
            <Textarea
              id="blog-excerpt"
              required
              minLength={10}
              maxLength={500}
              rows={2}
              placeholder="One- or two-sentence summary shown on the Parish Journal index."
              value={excerpt}
              onChange={(e) => {
                setExcerpt(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "excerpt"));
              }}
              invalid={Boolean(createFieldErrors.excerpt)}
              aria-describedby={getFieldDescribedBy("blog-excerpt", createFieldErrors.excerpt)}
            />
          </FormField>

          <FormField
            id="blog-content"
            label="Article Body (separate paragraphs with a blank line)"
            required
            charCount={{ current: content.length, max: 20000 }}
            error={createFieldErrors.content}
          >
            <Textarea
              id="blog-content"
              required
              minLength={20}
              maxLength={20000}
              rows={6}
              placeholder="Write the full parish article or homily text here..."
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "content"));
              }}
              invalid={Boolean(createFieldErrors.content)}
              aria-describedby={getFieldDescribedBy("blog-content", createFieldErrors.content)}
            />
          </FormField>

          {createError && <FormAlert tone="error">{createError}</FormAlert>}
          {createNotice && <FormAlert tone="success">{createNotice}</FormAlert>}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-6 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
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
          <FormAlert tone="error" className="mb-4">
            {listError}
          </FormAlert>
        )}
        {listNotice && (
          <FormAlert tone="success" className="mb-4">
            {listNotice}
          </FormAlert>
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
                        <div className="mt-0.5 text-[11px] text-muted-stone">/bulletins/{post.slug}</div>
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
                              href={`/bulletins/${post.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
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

      <FormModal
        open={editingPost !== null}
        title="Edit Parish Journal Entry"
        onClose={() => {
          setEditFieldErrors({});
          setEditError(null);
          setEditingPost(null);
        }}
        busy={editBusy}
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={editBusy}
              onClick={() => {
                setEditFieldErrors({});
                setEditError(null);
                setEditingPost(null);
              }}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-blog-form"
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
          </>
        }
      >
        <form
          id="edit-blog-form"
          onSubmit={submitEdit}
          noValidate
          className="space-y-4 text-sm"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="edit-blog-title"
              label="Article Title"
              required
              charCount={{ current: editTitle.length, max: 200 }}
              error={editFieldErrors.title}
            >
              <Input
                id="edit-blog-title"
                type="text"
                required
                minLength={3}
                maxLength={200}
                value={editTitle}
                onChange={(e) => {
                  setEditTitle(e.target.value);
                  setEditFieldErrors((prev) => omitFieldError(prev, "title"));
                }}
                invalid={Boolean(editFieldErrors.title)}
                aria-describedby={getFieldDescribedBy(
                  "edit-blog-title",
                  editFieldErrors.title
                )}
              />
            </FormField>

            <FormField
              id="edit-blog-author"
              label="Author Byline"
              required
              error={editFieldErrors.authorName}
            >
              <Input
                id="edit-blog-author"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={editAuthor}
                onChange={(e) => {
                  setEditAuthor(e.target.value);
                  setEditFieldErrors((prev) => omitFieldError(prev, "authorName"));
                }}
                invalid={Boolean(editFieldErrors.authorName)}
                aria-describedby={getFieldDescribedBy(
                  "edit-blog-author",
                  editFieldErrors.authorName
                )}
              />
            </FormField>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="edit-blog-category" label="Category">
              <Select
                id="edit-blog-category"
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
              >
                <option value="PARISH_NEWS">Parish News</option>
                <option value="HOMILY">Homily &amp; Reflection</option>
                <option value="MINISTRY_STORY">Ministry Story</option>
                <option value="FORMATION">Faith Formation</option>
                <option value="ANNOUNCEMENT">Announcement</option>
              </Select>
            </FormField>

            <FormField id="edit-blog-status" label="Status">
              <Select
                id="edit-blog-status"
                value={editStatus}
                onChange={(e) =>
                  setEditStatus(e.target.value as "DRAFT" | "PUBLISHED" | "ARCHIVED")
                }
              >
                <option value="PUBLISHED">Published</option>
                <option value="DRAFT">Draft</option>
                <option value="ARCHIVED">Archived</option>
              </Select>
            </FormField>

            <FormField
              id="edit-blog-cover"
              label="Cover Image"
              className="sm:col-span-2"
            >
              <Select
                id="edit-blog-cover"
                value={editCover}
                onChange={(e) => setEditCover(e.target.value)}
              >
                <option value="">No cover image</option>
                {editCover && !LOCAL_COVERS.some((cov) => cov.value === editCover) && (
                  <option value={editCover}>{editCover} (Current)</option>
                )}
                {LOCAL_COVERS.map((cov) => (
                  <option key={cov.value} value={cov.value}>
                    {cov.label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <FormField
            id="edit-blog-excerpt"
            label="Short Excerpt"
            required
            charCount={{ current: editExcerpt.length, max: 500 }}
            error={editFieldErrors.excerpt}
          >
            <Textarea
              id="edit-blog-excerpt"
              rows={2}
              required
              minLength={10}
              maxLength={500}
              value={editExcerpt}
              onChange={(e) => {
                setEditExcerpt(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "excerpt"));
              }}
              invalid={Boolean(editFieldErrors.excerpt)}
              aria-describedby={getFieldDescribedBy(
                "edit-blog-excerpt",
                editFieldErrors.excerpt
              )}
            />
          </FormField>

          <FormField
            id="edit-blog-content"
            label="Article Body"
            required
            charCount={{ current: editContent.length, max: 20000 }}
            error={editFieldErrors.content}
          >
            <Textarea
              id="edit-blog-content"
              rows={6}
              required
              minLength={20}
              maxLength={20000}
              value={editContent}
              onChange={(e) => {
                setEditContent(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "content"));
              }}
              invalid={Boolean(editFieldErrors.content)}
              aria-describedby={getFieldDescribedBy(
                "edit-blog-content",
                editFieldErrors.content
              )}
            />
          </FormField>

          {editError && <FormAlert tone="error">{editError}</FormAlert>}
        </form>
      </FormModal>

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
