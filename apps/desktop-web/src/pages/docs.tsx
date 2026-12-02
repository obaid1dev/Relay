import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Boxes,
  Braces,
  CheckCircle2,
  CircleHelp,
  Code2,
  FileJson,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Play,
  ShieldCheck,
  Terminal,
  Wrench,
} from "lucide-react";
import { cn } from "../lib/utils";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardHeader, Notice, PageHeader } from "../components/ui/card";
import { CodeBlock } from "../components/ui/code-block";

interface Section {
  id: string;
  title: string;
  icon: typeof BookOpen;
  body: ReactNode;
}

const sections: Section[] = [
  {
    id: "how-it-works",
    title: "How Relay works",
    icon: Layers,
    body: (
      <>
        <p>
          Relay turns a source you can already reach — a website, an API, or an OpenAPI document — into a{" "}
          <span className="text-ink">standalone TypeScript MCP server</span>. Relay does the reading, generates a real
          project on disk, builds it, and registers it here so you can test and connect it.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            { step: "01", title: "Read", body: "Parse an OpenAPI spec, probe an API, or drive a browser session and record elements." },
            { step: "02", title: "Compile", body: "Turn each operation or action into a typed MCP tool with a JSON input schema." },
            { step: "03", title: "Run", body: "Write the project, install the official SDK, build with TypeScript, and exercise it for real." },
          ].map((item) => (
            <div key={item.step} className="rounded-[9px] border border-border bg-elevated/30 p-3">
              <span className="font-mono text-[10px] text-faint">{item.step}</span>
              <p className="mt-0.5 text-[12.5px] font-medium text-ink">{item.title}</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>
        <p className="mt-4">
          The generated project is yours: open the folder, read the source, change it, commit it. Relay keeps a link to
          it but never hides it behind a proprietary format.
        </p>
        <Notice tone="neutral" icon={<Terminal size={13} />} title="Transport">
          Generated servers use <span className="font-mono text-[11px]">stdio</span>. There is no open port and no hosted
          relay. The MCP client starts the process, and the process talks to the target directly.
        </Notice>
      </>
    ),
  },
  {
    id: "quick-start",
    title: "Quick start",
    icon: Play,
    body: (
      <>
        <ol className="space-y-3">
          {[
            ["Start Relay", "Run npm run dev in the repository. The API listens on 4318 and the UI on 4317."],
            ["Pick a source", "Open Create MCP and choose OpenAPI, API documentation, or Website."],
            ["Review the tools", "Relay derives names, descriptions, and input schemas. Edit, disable, or add tools."],
            ["Generate", "Relay writes the project, installs @modelcontextprotocol/sdk, and compiles it with tsc."],
            ["Test", "Open Test, fill the inputs, and call the tool. A real MCP handshake happens in a child process."],
            ["Connect", "Copy the JSON into your MCP client, or let Relay update Claude Desktop with a backup."],
          ].map(([title, body], index) => (
            <li key={title} className="flex gap-3">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-mono text-[10px] text-muted">
                {index + 1}
              </span>
              <div>
                <p className="text-[12.5px] font-medium text-ink">{title}</p>
                <p className="text-[12px] leading-relaxed text-muted">{body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/create">
            <Button variant="primary" size="sm" icon={<Wrench size={12} />}>
              Create MCP
            </Button>
          </Link>
          <Link to="/sessions">
            <Button variant="secondary" size="sm" icon={<Globe size={12} />}>
              Browser sessions
            </Button>
          </Link>
        </div>
      </>
    ),
  },
  {
    id: "sources",
    title: "The three sources",
    icon: Boxes,
    body: (
      <>
        <div className="space-y-4">
          <div>
            <p className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
              <FileJson size={13} className="text-faint" /> OpenAPI JSON or YAML
            </p>
            <p className="mt-1">
              Upload a file, paste a document, or point Relay at a URL. Relay dereferences <code>$ref</code>, reads
              operations, parameters, request bodies, and security schemes, and creates one tool per operation. This is
              the highest-fidelity path.
            </p>
          </div>
          <div>
            <p className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
              <Braces size={13} className="text-faint" /> API documentation URL
            </p>
            <p className="mt-1">
              Relay fetches the URL and honestly attempts to parse it as OpenAPI — many documentation sites serve a spec
              behind the page. If it is HTML with no machine-readable document, Relay says so. It does not invent
              endpoints. You then set a base URL and add endpoints manually, and those compile into exactly the same
              generated server.
            </p>
          </div>
          <div>
            <p className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
              <Globe size={13} className="text-faint" /> Website
            </p>
            <p className="mt-1">
              Create a browser session, sign in yourself, then inspect a page. Relay observes real elements and forms and
              records clicks and field focus as stable locators — never typed values. You compose actions from those
              observations, or build one by hand.
            </p>
          </div>
        </div>
        <Notice tone="warning" title="Manual mode is first-class">
          When an API publishes no spec, Relay does not guess. A manually described endpoint or action is still a real,
          typed tool in a real generated server.
        </Notice>
      </>
    ),
  },
  {
    id: "tools",
    title: "Tools and schemas",
    icon: Wrench,
    body: (
      <>
        <p>
          Every tool has a name, a description written for a model, and a JSON Schema for its inputs. Relay derives the
          schema from path parameters, query parameters, headers, and request bodies for APIs; for browser actions it
          derives inputs from the fields you expose.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {[
            ["Destructive tools", "DELETE, destructive verbs, and actions you mark are recorded as destructive. Enabling one requires an explicit acknowledgement."],
            ["Disabled tools", "Disabled tools stay in the project definition as commented data and are not registered with the MCP server."],
            ["Result modes", "Browser actions can return text, an accessibility snapshot, a screenshot, or a JSON extraction."],
            ["Validation", "The generated server validates arguments against the schema before it sends a request or touches the page."],
          ].map(([title, body]) => (
            <div key={title} className="rounded-[8px] border border-border bg-elevated/30 p-3">
              <p className="text-[12px] font-medium text-ink">{title}</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{body}</p>
            </div>
          ))}
        </div>
        <p className="mt-4">A typical generated tool definition looks like this:</p>
        <CodeBlock
          language="typescript"
          maxHeight={260}
          code={`{
  name: "get_order",
  description: "Read a single order by its identifier.",
  inputSchema: {
    type: "object",
    properties: {
      orderId: { type: "string", description: "Order identifier" }
    },
    required: ["orderId"]
  },
  http: { method: "GET", path: "/orders/{orderId}" }
}`}
        />
      </>
    ),
  },
  {
    id: "project",
    title: "The generated project",
    icon: Code2,
    body: (
      <>
        <p>
          Relay writes a normal Node project. The API template has a small HTTP engine plus a generated{" "}
          <code>src/tools.ts</code>; the website template has a Playwright engine plus a generated{" "}
          <code>src/actions.ts</code>. Both ship a schema module, a tsconfig, a README, an <code>.env.example</code>, and
          a <code>.relay.json</code> marker.
        </p>
        <CodeBlock
          language="text"
          maxHeight={280}
          code={`my-server/
├─ src/
│  ├─ index.ts        # MCP stdio entry
│  ├─ tools.ts        # generated tool definitions
│  ├─ http.ts         # request engine (API projects)
│  └─ schema.ts       # JSON Schema validation
├─ dist/              # compiled output, entry: dist/index.js
├─ package.json
├─ tsconfig.json
├─ .env.example
├─ .relay.json
└─ README.md`}
        />
        <p className="mt-4">Runtime configuration is passed through the environment, never baked into source:</p>
        <CodeBlock
          language="env"
          maxHeight={180}
          code={`RELAY_BASE_URL=https://api.example.com
RELAY_AUTH_TYPE=bearer
RELAY_AUTH_VALUE=your-token
RELAY_AUTH_HEADER=
RELAY_HEADERS_JSON=
RELAY_TIMEOUT_MS=45000
RELAY_BROWSER_PROFILE=C:\\Users\\you\\.relay\\profiles\\...`}
        />
        <p className="mt-3">
          Relay injects these values when it starts or tests the server, and writes placeholders into client configs
          unless you explicitly opt in to including a stored credential.
        </p>
      </>
    ),
  },
  {
    id: "connect",
    title: "Connecting a client",
    icon: Terminal,
    body: (
      <>
        <p>Any MCP client that supports stdio servers can run the generated project. The minimal configuration is:</p>
        <CodeBlock
          language="json"
          maxHeight={260}
          code={`{
  "mcpServers": {
    "acme-support": {
      "command": "node",
      "args": ["C:\\\\Users\\\\you\\\\.relay\\\\projects\\\\acme-support-ab12cd\\\\dist\\\\index.js"],
      "env": {
        "RELAY_BASE_URL": "https://api.example.com",
        "RELAY_AUTH_TYPE": "bearer",
        "RELAY_AUTH_VALUE": "replace-with-your-token"
      }
    }
  }
}`}
        />
        <div className="mt-4 space-y-3 text-[12.5px] leading-relaxed text-muted">
          <p>
            <span className="text-ink">Claude Desktop.</span> The Connect tab can write{" "}
            <code>claude_desktop_config.json</code> for you. Relay makes a timestamped backup first. Restart Claude
            Desktop afterward.
          </p>
          <p>
            <span className="text-ink">Claude Code.</span> Copy the generated{" "}
            <code>claude mcp add</code> command and run it in a terminal.
          </p>
          <p>
            <span className="text-ink">Everything else.</span> Use the JSON with absolute paths, and set the environment
            the server needs. Tools are listed at <code>tools/list</code>; call them with <code>tools/call</code>.
          </p>
        </div>
      </>
    ),
  },
  {
    id: "browser",
    title: "Browser automation",
    icon: Globe,
    body: (
      <>
        <p>
          A browser session is a dedicated profile stored under Relay's data folder. Relay opens the installed{" "}
          <span className="text-ink">Google Chrome</span> through Playwright's official Chrome channel, in a normal
          visible window with tabs. You sign in yourself; Relay reuses the same profile for generated website servers.
          Cookies and passwords are never exported or written to generated source.
        </p>
        <p className="mt-3">
          Use <span className="text-ink">Connect account</span> to open Google's sign-in page. If Google rejects the
          automated browser, Relay cannot bypass that: sign in manually and use the recording workflow. Relay does not
          use stealth plugins or fingerprint spoofing, and it never touches your personal Chrome profile.
        </p>
        <code className="mt-3 block rounded-[8px] border border-border bg-input px-3 py-2 font-mono text-[11px] text-muted">
          npm run playwright:install&nbsp;&nbsp;# only for the Chromium fallback
        </code>
        <p className="mt-3">
          Only one process can use a profile at a time. If a session is open in Relay, close it before starting or
          testing a generated website server. The profile folder is kept when you close the session, so a sign-in
          survives Relay restarts.
        </p>
        <Notice tone="info" title="Recording is a guide">
          Recorded clicks and focus events are stored as locators for reference. Build the real action in the wizard so
          you control parameters, waits, assertions, and the result mode.
        </Notice>
      </>
    ),
  },
  {
    id: "security",
    title: "Security model",
    icon: ShieldCheck,
    body: (
      <>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ["SSRF protection", "Spec and documentation fetches reject private, loopback, link-local, and metadata ranges by default. You can allow private ranges explicitly in Settings."],
            ["Path confinement", "Generated projects are written under a configured absolute directory. Path traversal outside it is refused."],
            ["Encrypted secrets", "Credentials are encrypted at rest with AES-256-GCM. The key is generated locally with user-only permissions."],
            ["No secret logging", "Request bodies, headers, and credentials are not logged. Tool test output is redacted before it reaches the UI."],
            ["Timeouts", "Every HTTP request and browser action has a bounded timeout and response-size limit."],
            ["Confirmation", "Deleting servers, profiles, or all data requires a typed confirmation."],
            ["Dedicated browser profile", "Sessions use profiles under Relay's data folder. Relay refuses to open your personal Chrome profile and never copies its cookies."],
          ].map(([title, body]) => (
            <div key={title} className="flex gap-2.5 rounded-[8px] border border-border bg-elevated/30 p-3">
              <Lock size={13} className="mt-0.5 shrink-0 text-faint" />
              <div>
                <p className="text-[12px] font-medium text-ink">{title}</p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{body}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4">
          Relay is a local tool, not a hardened multi-user service. Do not expose the backend port to a network. Treat the
          generated servers with the same care as any process that holds an API credential or a signed-in browser
          profile.
        </p>
      </>
    ),
  },
  {
    id: "troubleshooting",
    title: "Troubleshooting",
    icon: CircleHelp,
    body: (
      <div className="space-y-3">
        {[
          ["The server will not start", "Open Logs on the project. The most common causes are a missing dist/index.js (run Build), a base URL that is not reachable from this machine, or a browser profile already in use."],
          ["npm install fails during generation", "Relay runs real npm. Check connectivity, registry configuration, and that the project directory is writable. The failing command and its output are shown in the generation job."],
          ["Playwright reports a missing executable", "Run npx playwright install chromium once. Relay uses the bundled Chromium build."],
          ["The spec URL is blocked", "Relay rejects private addresses by default. If the spec genuinely lives on your LAN, enable private network analysis in Settings."],
          ["A tool returns 401/403", "Set authentication in the project's Settings tab. Credentials are injected as environment variables when the server or a test starts; they are never written into source."],
          ["Claude Desktop does not see the server", "Fully quit and reopen Claude Desktop after Relay writes the config. Confirm the absolute path to dist/index.js exists."],
        ].map(([title, body]) => (
          <div key={title} className="rounded-[8px] border border-border p-3">
            <p className="text-[12.5px] font-medium text-ink">{title}</p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{body}</p>
          </div>
        ))}
      </div>
    ),
  },
];

export function DocsPage() {
  const [active, setActive] = useState(sections[0].id);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      { rootMargin: "-96px 0px -70% 0px", threshold: 0 },
    );
    for (const section of sections) {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-faint">
            <BookOpen size={11} /> Documentation
          </span>
        }
        title="Docs"
        description="How Relay reads a source, what it generates, how to run it, and how to keep it contained."
        actions={
          <Link to="/create">
            <Button variant="secondary" icon={<ArrowRight size={13} />}>
              Start building
            </Button>
          </Link>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav className="hidden lg:block">
          <div className="sticky top-[76px] space-y-0.5">
            <p className="mb-2 px-2 font-mono text-[10px] uppercase tracking-[0.1em] text-faint">On this page</p>
            {sections.map((section) => {
              const Icon = section.icon;
              return (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  onClick={() => setActive(section.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-[6px] px-2 py-[5px] text-[12px] transition-colors",
                    active === section.id ? "bg-accent-soft text-ink" : "text-muted hover:bg-hover hover:text-ink",
                  )}
                >
                  <Icon size={12} className={active === section.id ? "text-[color:var(--accent)]" : "text-faint"} />
                  {section.title}
                </a>
              );
            })}
          </div>
        </nav>

        <div className="min-w-0 space-y-6">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-border bg-elevated/30 px-4 py-3">
              <Badge tone="accent" dot>
                local-first
              </Badge>
              <Badge tone="neutral">stdio</Badge>
              <Badge tone="neutral">official MCP SDK</Badge>
              <Badge tone="neutral">TypeScript</Badge>
              <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-faint">
                <CheckCircle2 size={11} className="text-success" /> No hosted dependency
              </span>
            </div>
            <div className="p-4 text-[12.5px] leading-relaxed text-muted sm:p-5">
              Relay runs entirely on your machine. It stores its data in{" "}
              <code className="rounded border border-border bg-input px-1 py-0.5 font-mono text-[10.5px] text-ink">
                ~/.relay
              </code>{" "}
              (or <code className="rounded border border-border bg-input px-1 py-0.5 font-mono text-[10.5px] text-ink">RELAY_HOME</code>)
              and talks to the sources you configure.
            </div>
          </Card>

          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <section key={section.id} id={section.id} className="scroll-mt-24">
                <Card className="overflow-hidden">
                  <CardHeader
                    title={
                      <span className="inline-flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-[6px] border border-border bg-elevated text-faint">
                          <Icon size={12} />
                        </span>
                        {section.title}
                      </span>
                    }
                  />
                  <div className="space-y-3 p-4 text-[12.5px] leading-relaxed text-muted sm:p-5">{section.body}</div>
                </Card>
              </section>
            );
          })}

          <Card className="overflow-hidden">
            <CardHeader title="Still stuck?" description="The activity log and per-project logs usually say exactly what happened." />
            <div className="flex flex-wrap gap-2 p-4">
              <Link to="/activity">
                <Button variant="secondary" size="sm">
                  Open activity
                </Button>
              </Link>
              <Link to="/mcps">
                <Button variant="ghost" size="sm">
                  My MCPs
                </Button>
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
