
"use client";

import { useMemo, useRef, useState } from "react";
import {
  Search, Upload, BookOpen, FileText, Clock3, Grid2X2,
  List, MoreHorizontal, Plus, SlidersHorizontal, BookMarked,
  Trash2, X, File, CheckCircle2, Library, ArrowUpDown
} from "lucide-react";

type Resource = {
  id: number;
  title: string;
  author: string;
  type: "Book" | "Document";
  category: string;
  progress: number;
  updated: string;
  color: string;
};

const initialResources: Resource[] = [
  { id: 1, title: "Introduction to Machine Learning", author: "Tom M. Mitchell", type: "Book", category: "Computer Science", progress: 42, updated: "Today", color: "from-blue-600 to-indigo-900" },
  { id: 2, title: "Python Programming", author: "John Zelle", type: "Book", category: "Programming", progress: 68, updated: "Yesterday", color: "from-emerald-600 to-teal-900" },
  { id: 3, title: "Database Management Systems", author: "Raghu Ramakrishnan", type: "Book", category: "Computer Science", progress: 15, updated: "2 days ago", color: "from-orange-600 to-red-900" },
  { id: 4, title: "Artificial Intelligence Notes", author: "My Notes", type: "Document", category: "Artificial Intelligence", progress: 0, updated: "3 days ago", color: "from-violet-600 to-purple-900" },
  { id: 5, title: "Data Structures and Algorithms", author: "Mark Allen Weiss", type: "Book", category: "Programming", progress: 81, updated: "4 days ago", color: "from-cyan-600 to-blue-900" },
  { id: 6, title: "Semester Syllabus 2026", author: "University Document", type: "Document", category: "Academics", progress: 0, updated: "Last week", color: "from-pink-600 to-rose-900" },
];

const filters = ["All Resources", "Books", "Documents", "Recently Opened"];

export default function LibraryPage() {
  const [resources, setResources] = useState(initialResources);
  const [filter, setFilter] = useState("All Resources");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [sort, setSort] = useState("Recently added");
  const [selected, setSelected] = useState<Resource | null>(null);
  const [menuId, setMenuId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const visibleResources = useMemo(() => {
    let result = resources.filter((resource) => {
      const matchesSearch =
        resource.title.toLowerCase().includes(search.toLowerCase()) ||
        resource.author.toLowerCase().includes(search.toLowerCase()) ||
        resource.category.toLowerCase().includes(search.toLowerCase());

      const matchesFilter =
        filter === "All Resources" ||
        (filter === "Books" && resource.type === "Book") ||
        (filter === "Documents" && resource.type === "Document") ||
        (filter === "Recently Opened" && resource.updated === "Today");

      return matchesSearch && matchesFilter;
    });

    if (sort === "Title A–Z") {
      result = [...result].sort((a, b) => a.title.localeCompare(b.title));
    } else if (sort === "Reading progress") {
      result = [...result].sort((a, b) => b.progress - a.progress);
    }

    return result;
  }, [resources, filter, search, sort]);

  const handleFiles = (files: FileList | null) => {
    if (!files?.length) return;

    const allowed = Array.from(files).filter((file) =>
      /\.(pdf|docx|doc|txt|pptx|ppt)$/i.test(file.name)
    );

    if (!allowed.length) {
      setNotice("Please choose a supported PDF, DOCX, TXT or PPTX file.");
      return;
    }

    const additions: Resource[] = allowed.map((file, index) => ({
      id: Date.now() + index,
      title: file.name.replace(/\.[^/.]+$/, ""),
      author: "Uploaded by you",
      type: file.name.toLowerCase().endsWith(".pdf") ? "Book" : "Document",
      category: "My Uploads",
      progress: 0,
      updated: "Just now",
      color: "from-violet-600 to-indigo-900",
    }));

    setResources((previous) => [...additions, ...previous]);
    setNotice(`${allowed.length} file(s) added to this prototype.`);
    setFilter("All Resources");
  };

  const removeResource = (id: number) => {
    setResources((previous) => previous.filter((item) => item.id !== id));
    setMenuId(null);
    setSelected(null);
  };

  return (
    <div className="relative flex-1 overflow-y-auto bg-[#0b0d12]">
      <div className="mx-auto max-w-[1250px] px-5 py-8 sm:px-8 lg:px-10">

        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-violet-400">
              <Library size={14} /> YOUR KNOWLEDGE SPACE
            </div>
            <h1 className="text-3xl font-semibold tracking-tight">My Library</h1>
            <p className="mt-2 text-sm text-gray-500">
              All your books and learning resources, organized in one place.
            </p>
          </div>

          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium hover:bg-violet-500"
          >
            <Upload size={17} /> Upload resources
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.txt,.ppt,.pptx"
            className="hidden"
            onChange={(event) => {
              handleFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </div>

        {notice && (
          <div className="mt-5 flex items-center justify-between rounded-xl border border-violet-500/20 bg-violet-500/10 px-4 py-3 text-xs text-violet-200">
            <span>{notice}</span>
            <button onClick={() => setNotice("")}><X size={15}/></button>
          </div>
        )}

        <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Total resources", value: resources.length, icon: Library },
            { label: "Books", value: resources.filter((r) => r.type === "Book").length, icon: BookOpen },
            { label: "Documents", value: resources.filter((r) => r.type === "Document").length, icon: FileText },
            { label: "In progress", value: resources.filter((r) => r.progress > 0 && r.progress < 100).length, icon: Clock3 },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="rounded-2xl border border-white/[0.07] bg-[#121620] p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">{stat.label}</span>
                  <Icon size={17} className="text-violet-400"/>
                </div>
                <p className="mt-3 text-2xl font-semibold">{stat.value}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-9">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex gap-1 overflow-x-auto border-b border-white/[0.08]">
              {filters.map((item) => (
                <button
                  key={item}
                  onClick={() => setFilter(item)}
                  className={`shrink-0 border-b-2 px-3 py-3 text-xs transition ${
                    filter === item
                      ? "border-violet-500 text-violet-300"
                      : "border-transparent text-gray-500 hover:text-white"
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[180px] flex-1 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#121620] px-3 py-2.5 lg:flex-none">
                <Search size={16} className="text-gray-500"/>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search resources..."
                  className="w-full bg-transparent text-xs outline-none placeholder:text-gray-600"
                />
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#121620] px-3 py-2.5">
                <ArrowUpDown size={14} className="text-gray-500"/>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="bg-transparent text-xs text-gray-400 outline-none"
                >
                  <option className="bg-[#121620]">Recently added</option>
                  <option className="bg-[#121620]">Title A–Z</option>
                  <option className="bg-[#121620]">Reading progress</option>
                </select>
              </div>

              <div className="flex rounded-xl border border-white/[0.08] bg-[#121620] p-1">
                <button onClick={() => setView("grid")} className={`rounded-lg p-2 ${view === "grid" ? "bg-violet-500/20 text-violet-300" : "text-gray-500"}`}><Grid2X2 size={16}/></button>
                <button onClick={() => setView("list")} className={`rounded-lg p-2 ${view === "list" ? "bg-violet-500/20 text-violet-300" : "text-gray-500"}`}><List size={16}/></button>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-7 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-medium">{filter}</h2>
            <p className="mt-1 text-xs text-gray-600">{visibleResources.length} resources found</p>
          </div>
          <button onClick={() => fileRef.current?.click()} className="flex items-center gap-1 text-xs text-violet-400 hover:text-violet-300">
            <Plus size={15}/> Add new
          </button>
        </div>

        {visibleResources.length === 0 ? (
          <div className="mt-8 flex flex-col items-center rounded-2xl border border-dashed border-white/10 bg-[#11151e] px-5 py-16 text-center">
            <BookMarked size={34} className="text-gray-600"/>
            <h3 className="mt-4 text-base font-medium">No resources found</h3>
            <p className="mt-2 text-xs text-gray-500">Try another search or upload a new resource.</p>
            <button onClick={() => {setSearch(""); setFilter("All Resources");}} className="mt-5 text-xs text-violet-400">Clear filters</button>
          </div>
        ) : (
          <div className={view === "grid" ? "mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" : "mt-5 space-y-3"}>
            {visibleResources.map((resource) => (
              <div
                key={resource.id}
                className={`group relative overflow-visible rounded-2xl border border-white/[0.07] bg-[#121620] transition hover:border-violet-500/30 ${
                  view === "list" ? "flex items-center gap-4 p-4" : "p-4"
                }`}
              >
                <button
                  onClick={() => setSelected(resource)}
                  className={view === "list" ? "flex min-w-0 flex-1 items-center gap-4 text-left" : "w-full text-left"}
                >
                  <div className={`relative flex items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br ${resource.color} ${
                    view === "list" ? "h-16 w-12 shrink-0" : "mb-4 h-40 w-full"
                  }`}>
                    {resource.type === "Book" ? <BookOpen size={view === "list" ? 24 : 43} className="text-white/80"/> : <FileText size={view === "list" ? 24 : 43} className="text-white/80"/>}
                    {view === "grid" && (
                      <span className="absolute bottom-3 left-3 rounded-md bg-black/25 px-2 py-1 text-[9px] uppercase tracking-wider text-white/80">
                        {resource.type}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {view === "list" && <span className="text-[9px] uppercase tracking-wider text-violet-400">{resource.type}</span>}
                    </div>
                    <h3 className="mt-1 truncate text-sm font-medium group-hover:text-violet-300">{resource.title}</h3>
                    <p className="mt-1 truncate text-xs text-gray-500">{resource.author}</p>
                    <p className="mt-2 text-[10px] text-gray-600">{resource.category} · {resource.updated}</p>
                    {resource.progress > 0 && (
                      <div className="mt-4">
                        <div className="mb-2 flex justify-between text-[10px] text-gray-500">
                          <span>Reading progress</span><span>{resource.progress}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full bg-violet-500" style={{width: `${resource.progress}%`}}/>
                        </div>
                      </div>
                    )}
                  </div>
                </button>

                <div className={view === "list" ? "relative" : "absolute right-5 top-5"}>
                  <button onClick={() => setMenuId(menuId === resource.id ? null : resource.id)} className="rounded-lg bg-black/20 p-2 text-gray-400 hover:bg-white/10 hover:text-white">
                    <MoreHorizontal size={18}/>
                  </button>
                  {menuId === resource.id && (
                    <div className="absolute right-0 top-10 z-20 w-36 rounded-xl border border-white/10 bg-[#202531] p-1 shadow-xl">
                      <button onClick={() => {setSelected(resource); setMenuId(null);}} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-300 hover:bg-white/10"><BookOpen size={14}/> Open details</button>
                      <button onClick={() => removeResource(resource.id)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-red-400 hover:bg-white/10"><Trash2 size={14}/> Delete</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-10 rounded-2xl border border-violet-500/15 bg-violet-500/[0.05] p-5 sm:flex sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300"><BookOpen size={20}/></div>
            <div>
              <h3 className="text-sm font-medium">Build your knowledge library</h3>
              <p className="mt-1 text-xs text-gray-500">Upload resources to read, understand and remember more.</p>
            </div>
          </div>
          <button onClick={() => fileRef.current?.click()} className="mt-4 rounded-xl border border-violet-500/30 px-4 py-2.5 text-xs text-violet-300 hover:bg-violet-500/10 sm:mt-0">
            Upload a resource
          </button>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setSelected(null)}>
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#171c27] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div className={`flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br ${selected.color}`}>
                {selected.type === "Book" ? <BookOpen size={25}/> : <FileText size={25}/>}
              </div>
              <button onClick={() => setSelected(null)} className="rounded-lg p-2 text-gray-400 hover:bg-white/10"><X size={18}/></button>
            </div>
            <p className="mt-5 text-[10px] uppercase tracking-widest text-violet-400">{selected.type} · {selected.category}</p>
            <h2 className="mt-2 text-xl font-semibold">{selected.title}</h2>
            <p className="mt-2 text-sm text-gray-500">{selected.author}</p>
            <div className="mt-6 rounded-xl bg-white/[0.04] p-4">
              <div className="flex justify-between text-xs"><span className="text-gray-500">Reading progress</span><span>{selected.progress}%</span></div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-500" style={{width: `${selected.progress}%`}}/></div>
            </div>
            <p className="mt-4 text-xs text-gray-500">Last activity: {selected.updated}</p>
            <button onClick={() => setNotice("Reader workspace will be connected in the next UI development step.")} className="mt-6 w-full rounded-xl bg-violet-600 py-3 text-sm font-medium hover:bg-violet-500">Open resource</button>
          </div>
        </div>
      )}
    </div>
  );
}
