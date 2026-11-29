import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { docsAgentService } from '../../services/docsAgentService';
import { generateWordDoc, generateExcelSheet, generatePresentation } from '../../services/generatorService';
import ProjectsDocs from './components/ProjectsDocs';
import LiveExecution from './components/LiveExecution';
import DocsChat from './components/DocsChat';
import DashboardRenderer from '../../components/dashboard/DashboardRenderer';
import './DocsAgent.css';

const DocsAgentPage = () => {
    const { user } = useAuth();
    const [leftWidth, setLeftWidth] = useState(window.innerWidth * 0.25);
    const [rightWidth, setRightWidth] = useState(window.innerWidth * 0.30);
    const [activeMobileScreen, setActiveMobileScreen] = useState('chat');
    const [agentStatus, setAgentStatus] = useState('Ready');

    // Data State
    const [projects, setProjects] = useState([]);
    const [standaloneDocs, setStandaloneDocs] = useState([]);
    const [currentDoc, setCurrentDoc] = useState(null); // Active document in editor
    const [currentProject, setCurrentProject] = useState(null); // Active project context
    const [revalReminders, setRevalReminders] = useState([]); // Overdue doc names for chat reminders
    const [selectedDocIds, setSelectedDocIds] = useState([]); // Multiple docs for analysis
    const [analyticsData, setAnalyticsData] = useState(null); // Data for AnalyticsHub
    const [wordReport, setWordReport] = useState({ buffer: null, name: null, pdfBuffer: null, pdfName: null }); // For download

    // Robust derivation of all documents
    const allDocs = useMemo(() => {
        return [
            ...standaloneDocs,
            ...projects.flatMap(p => (p.documents || []).map(d => ({ ...d, projectName: p.name })))
        ];
    }, [standaloneDocs, projects]);

    const toggleDocSelection = (docId) => {
        setSelectedDocIds(prev =>
            prev.includes(docId)
                ? prev.filter(id => id !== docId)
                : [...prev, docId]
        );
    };

    /**
     * Called by DocsChat when document analysis completes.
     * Shows the AnalyticsHub panel and refreshes the Docs sidebar.
     */
    const handleAnalysisResult = (result) => {
        if (result?.analysisReport) {
            setAnalyticsData(result.analysisReport);
        }
        if (result?.wordReportBuffer || result?.pdfReportBuffer) {
            setWordReport({
                buffer: result.wordReportBuffer,
                name: result.wordReportName,
                pdfBuffer: result.pdfReportBuffer,
                pdfName: result.pdfReportName
            });
        }

        if (result?.savedDoc) {
            const newDoc = {
                ...result.savedDoc,
                createdAt: new Date().toISOString(),
                type: 'word'
            };

            if (result.savedDoc.projectId) {
                setProjects(prev => prev.map(p =>
                    String(p.id) === String(result.savedDoc.projectId)
                        ? { ...p, documents: [newDoc, ...(p.documents || [])], docCount: (p.docCount || 0) + 1 }
                        : p
                ));
            } else {
                setStandaloneDocs(prev => [newDoc, ...prev]);
            }
        } else if (result?.updatedDocs) {
            setStandaloneDocs(result.updatedDocs);
        }
    };

    /**
     * Dual-mode inline undo handler attached to each user message.
     *
     * mode === 'GET_SNAPSHOT':
     *   Returns a deep snapshot of all recoverable state BEFORE a command runs.
     *   Called in DocsChat right before adding a user message.
     *
     * mode === 'RESTORE':
     *   Restores the captured snapshot, reverting the document/project/execution
     *   state to what it was before that command was executed.
     */
    const handleInlineUndo = (mode, _msgId, snapshot) => {
        if (mode === 'GET_SNAPSHOT') {
            // Return a plain-object copy of all state that can be restored
            return {
                currentDoc: currentDoc ? { ...currentDoc } : null,
                standaloneDocs: standaloneDocs.map(d => ({ ...d })),
                projects: projects.map(p => ({ ...p })),
                executionState: { ...executionState, liveUpdates: [] },
                analyticsData: analyticsData ? { ...analyticsData } : null,
                wordReport: { ...wordReport }
            };
        }

        if (mode === 'RESTORE') {
            if (!snapshot) {
                // No snapshot (e.g. first message) — full reset
                setCurrentDoc(null);
                setExecutionState(prev => ({ ...prev, status: 'idle', plan: null, liveUpdates: [] }));
                setAnalyticsData(null);
                setWordReport({ buffer: null, name: null });
                console.log('[InlineUndo] Restored to initial state (no snapshot)');
                return;
            }
            // Restore all captured state
            setCurrentDoc(snapshot.currentDoc);
            setStandaloneDocs(snapshot.standaloneDocs);
            setProjects(snapshot.projects);
            setExecutionState({
                ...snapshot.executionState,
                status: 'idle',
                liveUpdates: []
            });
            setAnalyticsData(snapshot.analyticsData);
            setWordReport(snapshot.wordReport);
            console.log('[InlineUndo] Restored snapshot:', _msgId);
        }
    };

    const fetchInitialData = async () => {
        try {
            const [fetchedProjects, fetchedDocs] = await Promise.all([
                docsAgentService.getProjects(),
                docsAgentService.getDocuments()
            ]);
            setProjects(fetchedProjects);
            setStandaloneDocs(fetchedDocs);

            // Check for overdue revaluation docs
            const allDocs = [
                ...fetchedDocs,
                ...fetchedProjects.flatMap(p => p.documents || [])
            ];
            const overdueDocs = allDocs.filter(d => d.isDue);
            if (overdueDocs.length > 0) {
                setRevalReminders(overdueDocs.map(d => d.name));
            }
        } catch (error) {
            console.error("Failed to load initial data:", error);
        }
    };

    useEffect(() => {
        if (user?.token) {
            fetchInitialData();
        }
    }, [user?.token]);

    // ANALYTICS: fire feature_viewed once on page mount
    // Default view is doc_create; specific features (analyze, merge, etc.) 
    // get a viewed event when the user actually types/submits a command toward them.
    useEffect(() => {
        if (!user?.token) return;
        import('../../utils/analyticsClient').then(({ logFeatureEvent }) => {
            logFeatureEvent('doc_create', 'feature_viewed');
        });
    }, [user?.token]); // runs once when authenticated

    // Execution State Machine
    const [executionState, setExecutionState] = useState({
        mode: 'guided', // 'guided' (Plan first) or 'fast' (Direct)
        status: 'idle', // idle, planning, executing
        activeObject: null, // project or doc
        currentStep: 0,
        totalSteps: 0,
        liveUpdates: [] // Array of strings for micro-logs
    });

    const [isSidebarSyncing, setIsSidebarSyncing] = useState(false);
    const [chatTrigger, setChatTrigger] = useState(null);
    const [isPaused, setIsPaused] = useState(false);
    const isPausedRef = useRef(false);

    useEffect(() => {
        isPausedRef.current = isPaused;
    }, [isPaused]);

    const [historyStack, setHistoryStack] = useState([]); // Array of { content, messages }
    const [pastConversations, setPastConversations] = useState([
        { id: 1, title: 'Q1 Marketing Strategy', date: 'Yesterday' },
        { id: 2, title: 'Budget Allocation Plan', date: '2 days ago' }
    ]);

    const containerRef = useRef(null);
    const isResizingLeft = useRef(false);
    const isResizingRight = useRef(false);

    const [statusPos, setStatusPos] = useState(null); // {x, y} or null
    const isDraggingStatus = useRef(false);
    const dragOffset = useRef({ x: 0, y: 0 });

    useEffect(() => {
        const handleMouseMove = (e) => {
            if (isResizingLeft.current) {
                const newWidth = e.clientX;
                const maxAllowedWidth = window.innerWidth - rightWidth - 350; // Leave 350px for center
                if (newWidth > 200 && newWidth < maxAllowedWidth) {
                    setLeftWidth(newWidth);
                }
            }
            if (isResizingRight.current) {
                const newWidth = window.innerWidth - e.clientX;
                const maxAllowedWidth = window.innerWidth - leftWidth - 350; // Leave 350px for center
                if (newWidth > 200 && newWidth < maxAllowedWidth) {
                    setRightWidth(newWidth);
                }
            }
            if (isDraggingStatus.current) {
                setStatusPos({
                    x: e.clientX - dragOffset.current.x,
                    y: e.clientY - dragOffset.current.y
                });
            }
        };

        const handleMouseUp = () => {
            isResizingLeft.current = false;
            isResizingRight.current = false;
            isDraggingStatus.current = false;
            document.body.style.cursor = 'default';
        };

        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
    }, []);

    const handleStatusMouseDown = (e) => {
        isDraggingStatus.current = true;
        const rect = e.currentTarget.getBoundingClientRect();
        dragOffset.current = {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };
        document.body.style.cursor = 'grabbing';

        // If starting from default centered position, verify coordinates
        if (!statusPos) {
            setStatusPos({ x: rect.left, y: rect.top });
        }
    };


    // Helper to log micro-updates
    const addLiveUpdate = (msg) => {
        setExecutionState(prev => ({
            ...prev,
            liveUpdates: [...prev.liveUpdates, msg]
        }));
    };

    // Helper to convert structured AI data to Preview-able Text
    const convertToMarkdown = (generation) => {
        const { type, data } = generation;
        if (type === 'word') {
            let md = '';

            // Document-level banner
            if (data.watermark) md += `> ⚠️ **Watermark:** "${data.watermark}"\n\n`;
            if (data.header) md += `> 📄 **Header:** ${data.header}\n`;
            if (data.footer) md += `> 📎 **Footer:** ${data.footer}\n`;
            if (data.watermark || data.header || data.footer) md += '\n---\n\n';
            if (data.protection?.readOnly) md += `> 🔒 **Document Protection:** Read-only (form fields only)\n\n`;

            md += `# ${data.title || 'Untitled Document'}\n\n`;

            const renderText = (t) => (t || '').replace(/{{([^}]+)}}/g, '**[$1]**');

            const calcPreview = (values, operation) => {
                const nums = values.map(v => parseFloat(v)).filter(n => !isNaN(n));
                if (nums.length === 0) return '-';
                switch ((operation || '').toUpperCase()) {
                    case 'SUM': return nums.reduce((a, b) => a + b, 0).toLocaleString();
                    case 'AVERAGE': return (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2);
                    case 'MIN': return Math.min(...nums).toLocaleString();
                    case 'MAX': return Math.max(...nums).toLocaleString();
                    default: return nums.reduce((a, b) => a + b, 0).toLocaleString();
                }
            };

            data.sections?.forEach(sec => {
                const level = sec.level || 1;
                const headingPrefix = '#'.repeat(level + 1);
                if (sec.heading && sec.heading.trim()) md += `${headingPrefix} ${sec.heading}\n\n`;

                if (sec.blocks && Array.isArray(sec.blocks)) {
                    sec.blocks.forEach(block => {
                        switch (block.type) {
                            case 'cover_page':
                                md += `---\n`;
                                md += `\n<div align="center">\n\n`;
                                md += `# ${renderText(block.title || data.title || 'Report Title')}\n\n`;
                                if (block.subtitle) md += `*${renderText(block.subtitle)}*\n\n`;
                                if (block.company) md += `**${renderText(block.company)}**\n\n`;
                                if (block.date) md += `${renderText(block.date)}\n\n`;
                                if (block.logo_url) md += `![Logo](${block.logo_url})\n\n`;
                                md += `</div>\n\n---\n\n`;
                                break;
                            case 'paragraph':
                                md += `${renderText(block.text)}\n\n`;
                                break;
                            case 'bullet':
                                (block.items || []).forEach(item => { md += `• ${renderText(item)}\n`; });
                                md += '\n';
                                break;
                            case 'numbered':
                                (block.items || []).forEach((item, i) => { md += `${i + 1}. ${renderText(item)}\n`; });
                                md += '\n';
                                break;
                            case 'subheading':
                                md += `${'#'.repeat((block.level || 2) + 1)} ${block.text}\n\n`;
                                break;
                            case 'table':
                                if (block.headers) {
                                    md += `| ${block.headers.join(' | ')} |\n`;
                                    md += `| ${block.headers.map(() => '---').join(' | ')} |\n`;
                                    (block.rows || []).forEach(row => {
                                        const cells = Array.isArray(row) ? row : Object.values(row);
                                        md += `| ${cells.map(c => renderText(String(c || ''))).join(' | ')} |\n`;
                                    });
                                    md += '\n';
                                }
                                break;
                            case 'formula_table': {
                                if (!block.headers || !Array.isArray(block.headers)) break;
                                const hasFormulas = block.formulas && block.formulas.length > 0;
                                const allHeaders = hasFormulas ? [...block.headers, ...block.formulas.map(f => `**${f.column}**`)] : block.headers;
                                md += `| ${allHeaders.join(' | ')} |\n`;
                                md += `| ${allHeaders.map(() => '---').join(' | ')} |\n`;
                                (block.rows || []).forEach(row => {
                                    const cells = Array.isArray(row) ? row : Object.values(row);
                                    const formulaCells = hasFormulas ? block.formulas.map(f => calcPreview(cells.slice(1), f.operation)) : [];
                                    md += `| ${[...cells, ...formulaCells].map(c => renderText(String(c ?? ''))).join(' | ')} |\n`;
                                });
                                if (hasFormulas) {
                                    const allRows = (block.rows || []).map(r => Array.isArray(r) ? r : Object.values(r));
                                    const totalCells = block.formulas.map(f => `**${calcPreview(allRows.map(r => r.slice(1)).flat(), f.operation)}**`);
                                    md += `| **TOTAL/AVG** | ${block.headers.slice(1).map(() => '').join(' | ')} | ${totalCells.join(' | ')} |\n`;
                                }
                                md += '\n';
                                break;
                            }

                            case 'styled_paragraph': {
                                const style = block.style_name || 'Normal';
                                const prefix = style.startsWith('Heading') ? '#'.repeat(parseInt(style.split(' ')[1]) + 1) + ' ' : '';
                                md += `${prefix}${renderText(block.text)}\n\n`;
                                break;
                            }
                            case 'author_section': {
                                md += `> **Author:** ${block.author || 'Anonymous'}${block.role ? ` (${block.role})` : ''}\n`;
                                if (block.blocks) {
                                    block.blocks.forEach(sub => {
                                        if (sub.type === 'paragraph') md += `> ${renderText(sub.text)}\n`;
                                    });
                                }
                                md += '\n';
                                break;
                            }
                            case 'toc': {
                                md += `## ${block.title || 'Table of Contents'}\n\n`;
                                if (data.sections) {
                                    data.sections.forEach((sec, idx) => {
                                        if (sec.heading) md += `${idx + 1}. ${sec.heading}\n`;
                                    });
                                }
                                md += '\n---\n\n';
                                break;
                            }
                            case 'page_break':
                                md += `\n---\n*— Page Break —*\n---\n\n`;
                                break;
                            case 'image':
                                if (block.url || data.image_url) {
                                    md += `![${block.caption || 'Image'}](${block.url || data.image_url})\n\n`;
                                } else {
                                    md += `> 🖼️ **[Image Placeholder: ${block.caption || 'Insert image here'}]** *(${block.width || 400}×${block.height || 250}px)*\n\n`;
                                }
                                break;
                            case 'graph':
                            case 'chart':
                                md += `> 📊 **Chart:** ${block.title || data.graph_config?.title || 'Data Visualization'}\n`;
                                if (block.data || data.graph_config?.data) {
                                    const graphData = block.data || data.graph_config?.data;
                                    md += `| ${block.type || 'Value'} | Amount |\n`;
                                    md += `| --- | --- |\n`;
                                    graphData.forEach(d => {
                                        md += `| ${d.name} | ${d.value} |\n`;
                                    });
                                }
                                md += '\n';
                                break;
                            case 'watermark':
                                md += `> ⚠️ **Watermark:** "${block.text}"\n\n`;
                                break;
                            default:
                                if (block.text) md += `${renderText(block.text)}\n\n`;
                        }
                    });
                } else if (sec.content) {
                    md += `${sec.content}\n\n`;
                }
            });
            return md;
        }
        if (type === 'excel') {
            let md = `# ${data.fileName}\n\n`;
            data.sheets?.forEach(sheet => {
                md += `### Sheet: ${sheet.name}\n`;
                if (sheet.headers) {
                    md += `| ${sheet.headers.join(' | ')} |\n`;
                    md += `| ${sheet.headers.map(() => '---').join(' | ')} |\n`;
                }
                sheet.rows?.forEach(row => {
                    const values = row.cells.map(c => c.value);
                    md += `| ${values.join(' | ')} |\n`;
                });
                md += '\n';
            });
            return md;
        }
        if (type === 'ppt') {
            let md = `# ${data.fileName}\n\n`;
            data.slides?.forEach((slide, i) => {
                md += `--- Slide ${i + 1} (${slide.layoutType || 'BULLETS'}) ---\n`;
                if (slide.layoutType === 'TITLE_COVER') {
                    md += `## ✨ ${slide.title}\n`;
                } else if (slide.layoutType === 'DIAGONAL_SPLIT') {
                    md += `## 🚀 ${slide.title} (High-Impact Split)\n`;
                } else {
                    md += `## ${slide.title}\n`;
                }

                if (slide.layoutType === 'BIG_FACT' && slide.bigFact) {
                    md += `### 💥 ${slide.bigFact.value}\n> ${slide.bigFact.label}\n\n`;
                }

                if (slide.layoutType === 'QUOTE') {
                    md += `> "${slide.title || slide.bullets?.[0] || ''}"\n`;
                    if (slide.bullets && slide.bullets.length > 1) md += `— *${slide.bullets[1]}*\n\n`;
                }

                if (slide.layoutType === 'SECTION_DIVIDER') {
                    md += `\n---\n## 🎯 ${slide.title}\n---\n\n`;
                }

                if (slide.layoutType === 'SWOT_ANALYSIS' && slide.swot) {
                    md += `#### 🛡️ SWOT Analysis:\n`;
                    md += `* **Strengths**: ${slide.swot.s?.join(', ')}\n`;
                    md += `* **Weaknesses**: ${slide.swot.w?.join(', ')}\n`;
                    md += `* **Opportunities**: ${slide.swot.o?.join(', ')}\n`;
                    md += `* **Threats**: ${slide.swot.t?.join(', ')}\n`;
                    md += '\n';
                }

                if (slide.layoutType === 'FUNNEL' && slide.funnelStages) {
                    md += `#### ⏳ Sales Funnel:\n`;
                    slide.funnelStages.forEach(s => md += `* **${s.label}**: ${s.value}\n`);
                    md += '\n';
                }

                if (slide.layoutType === 'THREE_COLUMNS' && slide.threeColumns) {
                    md += `#### 🏛️ Three Pillars:\n`;
                    slide.threeColumns.slice(0, 3).forEach(c => md += `* **${c.title}**: ${c.text}\n`);
                    md += '\n';
                }

                if ((slide.layoutType === 'DATA_GRID' || slide.layoutType === 'DASHBOARD') && (slide.dataGrid || slide.dashboardMetrics)) {
                    md += `#### 📊 Matrix / Dashboard:\n`;
                    const items = slide.dataGrid || slide.dashboardMetrics;
                    items.slice(0, 6).forEach(i => md += `* **${i.label}**: ${i.value}${i.trend ? ` (${i.trend})` : ''}\n`);
                    md += '\n';
                }

                if (slide.layoutType === 'PROCESS_FLOW' && slide.processFlow) {
                    md += `#### 🔄 Process Flow:\n`;
                    slide.processFlow.forEach((step, idx) => md += `${idx + 1}. **${step.label}**\n`);
                    md += '\n';
                }

                if (slide.layoutType === 'DASHBOARD' && slide.dashboardMetrics) {
                    md += `#### 📈 Dashboard Metrics:\n`;
                    slide.dashboardMetrics.forEach(m => md += `* **${m.label}**: ${m.value} (${m.trend || ''})\n`);
                    md += '\n';
                }

                if (slide.layoutType === 'FUNNEL' && slide.funnelStages) {
                    md += `#### 🔽 Funnel Stages:\n`;
                    slide.funnelStages.forEach((stage, idx) => md += `${idx + 1}. **${stage.label}**: ${stage.value}\n`);
                    md += '\n';
                }

                if (slide.layoutType === 'QUADRANT' && slide.quadrants) {
                    md += `#### ⊞ Strategic Quadrant:\n`;
                    slide.quadrants.forEach(q => md += `* ${q}\n`);
                    md += '\n';
                }

                if (slide.layoutType === 'INFOGRAPHIC' && slide.infographic) {
                    md += `#### 📊 Highlight: ${slide.infographic.metric}\n> Icon: ${slide.infographic.icon}\n\n`;
                }

                if (slide.layoutType === 'COMPARISON' && slide.comparison) {
                    md += `#### ⚖️ Comparison:\n| Left | Right |\n| --- | --- |\n`;
                    const left = slide.comparison.left || [];
                    const right = slide.comparison.right || [];
                    const maxRows = Math.max(left.length, right.length);
                    for (let r = 0; r < maxRows; r++) {
                        md += `| ${left[r] || ''} | ${right[r] || ''} |\n`;
                    }
                    md += '\n';
                }

                if (slide.layoutType === 'IMAGE_LEFT' || slide.layoutType === 'IMAGE_RIGHT') {
                    const side = slide.layoutType === 'IMAGE_LEFT' ? 'Left' : 'Right';
                    md += `#### 🖼️ Visual on the ${side}\n`;
                    if (slide.bullets && slide.bullets.length > 0) {
                        slide.bullets.forEach(b => md += `* ${b}\n`);
                    }
                }

                if (slide.layoutType === 'TIMELINE' && slide.timeline) {
                    md += `#### 📅 Timeline / Road-map:\n`;
                    slide.timeline.forEach(t => md += `* **${t.date || t.label}**: ${t.text || t.detail || ''}\n`);
                }

                if (slide.bullets && slide.bullets.length > 0 && !['IMAGE_LEFT', 'IMAGE_RIGHT'].includes(slide.layoutType)) {
                    slide.bullets.forEach(b => md += `* ${b}\n`);
                }

                if (slide.imageQuery || slide.imageHint) {
                    md += `\n> 🖼️ *Dynamic Visual:* ${slide.imageQuery || slide.imageHint}\n`;
                }
                md += '\n';
            });
            return md;
        }
        if (type === 'dashboard') {
            let md = `# Dashboard: ${data.title}\n\n`;
            data.widgets?.forEach(widget => {
                md += `## ${widget.title}\n`;
                if (widget.type === 'kpi') md += `> **Metric:** ${widget.value} (${widget.change})\n`;
                if (widget.type === 'chart') md += `> **Visual:** ${widget.chartType} chart showing ${widget.description}\n`;
                if (widget.type === 'table') md += `> **Data:** ${widget.rows.length} rows of tabular intelligence\n`;
                md += '\n';
            });
            return md;
        }
        return 'Empty Content';
    };


    const runDetailedExecution = async (intentData) => {
        setIsSidebarSyncing(true);
        setAgentStatus('Executing');

        // Ensure status is 'executing' and preserve any initial logs (like Analyst output)
        setExecutionState(prev => ({
            ...prev,
            status: 'executing',
            currentStep: 1,
            totalSteps: 5
        }));

        try {
            // Detect if this is a MODIFY operation (active doc exists)
            const isModify = !!currentDoc && currentDoc.id;

            // Step 1: Logic Mapping
            addLiveUpdate(isModify ? 'Looking at your current document...' : 'Getting your request ready...');
            await new Promise(r => setTimeout(r, 600));
            setExecutionState(prev => ({ ...prev, currentStep: 2 }));

            // Step 2: Querying the Engine
            addLiveUpdate(isModify ? 'Figuring out the changes you want...' : 'Thinking about what to build...');
            let response = intentData.payload;

            // If we don't have a valid payload (from the modular pipeline), generate one
            if (!response || (!response.document && !response.needs_clarification && !response.generation)) {
                response = await docsAgentService.generateResponse(
                    intentData.description,
                    isModify ? 'MODIFY' : 'CREATE',
                    { currentDoc: isModify ? currentDoc : null }
                );

                // Explicitly check for rate limit/fallback messages or system alerts
                if (response.intent === 'QUERY' && (response.text.includes('alert') || response.text.includes('unstable'))) {
                    throw new Error(response.text.split(': ')[1] || response.text);
                }
            }

            // Sync metadata if returned by consolidated query
            if (response.metadata) {
                intentData.metadata = { ...intentData.metadata, ...response.metadata };
            }

            addLiveUpdate('Putting the pieces together...');
            setExecutionState(prev => ({ ...prev, currentStep: 3 }));
            await new Promise(r => setTimeout(r, 500));

            // Handle Analytics/Comparison results specifically
            if (response.intent === 'ANALYZE' || response.intent === 'COMPARE') {
                setAnalyticsData(response);
                setCurrentDoc(null);
                setAgentStatus('Analysis Complete');
                addLiveUpdate('✅ Multi-document intelligence synthesis complete!');
                setExecutionState(prev => ({ ...prev, status: 'idle' }));
                return;
            }

            // Step 3: Handle Generation Payload
            if (response && (response.document || (response.generation && response.generation.type))) {
                let savedDoc;

                if (response.document) {
                    addLiveUpdate('Saving your work and finishing up...');
                    setExecutionState(prev => ({ ...prev, currentStep: 5 }));
                    savedDoc = response.document;

                    if (isModify) {
                        // Refresh sidebar data to reflect updates
                        setStandaloneDocs(prev => prev.map(d => String(d.id) === String(savedDoc.id) ? { ...d, ...savedDoc } : d));
                        setProjects(prev => prev.map(p => ({
                            ...p,
                            documents: (p.documents || []).map(d => String(d.id) === String(savedDoc.id) ? { ...d, ...savedDoc } : d)
                        })));
                    } else {
                        // Update UI state
                        if (savedDoc.projectId) {
                            setProjects(prev => prev.map(p =>
                                String(p.id) === String(savedDoc.projectId)
                                    ? {
                                        ...p,
                                        documents: [savedDoc, ...(p.documents || [])].filter((d, idx, self) => self.findIndex(x => x.id === d.id) === idx),
                                        docCount: (p.docCount || 0) + 1
                                    }
                                    : p
                            ));
                        } else {
                            setStandaloneDocs(prev => {
                                const exists = prev.some(d => String(d.id) === String(savedDoc.id));
                                return exists ? prev.map(d => String(d.id) === String(savedDoc.id) ? savedDoc : d) : [savedDoc, ...prev];
                            });
                        }
                    }
                } else {
                    const { type, data } = response.generation;
                    addLiveUpdate(isModify ? `Updating your ${type.toUpperCase()} document...` : `Creating your ${type.toUpperCase()} file...`);
                    setExecutionState(prev => ({ ...prev, currentStep: 4 }));

                    // Convert to preview content
                    const content = convertToMarkdown(response.generation);

                    // Step 4: Logic Implementation
                    addLiveUpdate(isModify ? `Applying changes to: ${currentDoc.name}` : `Designing document: ${data.title || data.fileName || 'Intelligence Board'}`);
                    setExecutionState(prev => ({ ...prev, currentStep: 4 }));

                    // Step 5: Final Persistence
                    addLiveUpdate('Saving your work and finishing up...');
                    setExecutionState(prev => ({ ...prev, currentStep: 5 }));

                    const metadata = intentData.metadata || {};

                    if (isModify) {
                        // *** IN-PLACE UPDATE ***
                        savedDoc = await docsAgentService.updateDocument(currentDoc.id, {
                            content: content,
                            rawStructure: data,
                            metadata: {
                                ...currentDoc.metadata,
                                purpose: metadata.purpose || currentDoc.metadata?.purpose || 'Updated Document',
                                category: metadata.category || currentDoc.metadata?.category || 'General',
                                confidenceScore: metadata.confidenceScore || 0.9
                            }
                        });

                        // Refresh sidebar data to reflect updates
                        setStandaloneDocs(prev => prev.map(d => String(d.id) === String(savedDoc.id) ? { ...d, ...savedDoc } : d));
                        setProjects(prev => prev.map(p => ({
                            ...p,
                            documents: (p.documents || []).map(d => String(d.id) === String(savedDoc.id) ? { ...d, ...savedDoc } : d)
                        })));
                    } else if (response.document) {
                        // *** ALREADY SAVED BY BACKEND (e.g. Dashboards) ***
                        savedDoc = response.document;

                        // Update UI state
                        if (savedDoc.projectId) {
                            setProjects(prev => prev.map(p =>
                                String(p.id) === String(savedDoc.projectId)
                                    ? {
                                        ...p,
                                        documents: [savedDoc, ...(p.documents || [])],
                                        docCount: (p.docCount || 0) + 1
                                    }
                                    : p
                            ));
                        } else {
                            setStandaloneDocs(prev => [savedDoc, ...prev]);
                        }
                    } else {
                        // *** CREATE NEW (Standard Doc types) ***
                        savedDoc = await docsAgentService.createDocument({
                            name: data.fileName || data.title || intentData.topic || 'Report',
                            type: type,
                            content: content,
                            rawStructure: data,
                            projectId: intentData.projectId,
                            metadata: {
                                purpose: metadata.purpose || 'Generated Document',
                                category: metadata.category || 'General',
                                entities: metadata.entities || [],
                                confidenceScore: metadata.confidenceScore || 0.9
                            }
                        });

                        // Update UI state
                        if (intentData.projectId) {
                            setProjects(prev => prev.map(p =>
                                String(p.id) === String(intentData.projectId)
                                    ? {
                                        ...p,
                                        documents: [savedDoc, ...(p.documents || [])],
                                        docCount: (p.docCount || 0) + 1
                                    }
                                    : p
                            ));
                        } else {
                            setStandaloneDocs(prev => [savedDoc, ...prev]);
                        }
                    }
                }

                setCurrentDoc(savedDoc);

                // Re-sync to workspace disabled as per local save disabled feature

                if (isModify) {
                    addLiveUpdate('✅ Changes applied! Your document is updated.');
                    addLiveUpdate('📥 Download the file to access the latest changes.');
                } else {
                    addLiveUpdate('✅ Done! Your document is ready for you.');
                }
                setAgentStatus('Success!');
            } else if (response && response.needs_clarification) {
                // Return to idle gracefully
                addLiveUpdate("Waiting for your clarification...");
                setAgentStatus('Ready');
            } else {
                // Return to idle but keep the text response visible in chat
                addLiveUpdate("⚠️ I found some information, but I couldn't create the file yet.");
                const respText = response?.text || response?.message || "No textual response received.";
                addLiveUpdate(`Response: "${respText.substring(0, 40)}..."`);
                setAgentStatus('Ready');
            }
        } catch (error) {
            console.error("Execution Failed:", error);
            addLiveUpdate(`❌ Execution failure: ${error.message}`);
            setAgentStatus('Failed');
        } finally {
            setIsSidebarSyncing(false);
            // If it failed, don't auto-reset the logs immediately so user can read them
            const resetDelay = agentStatus === 'Failed' ? 8000 : 4000;
            setTimeout(() => {
                setExecutionState(prev => ({ ...prev, status: 'idle' }));
                setAgentStatus('Ready');
            }, resetDelay);
        }
    };

    const handleUndo = () => {
        if (historyStack.length === 0) return;
        const lastState = historyStack[historyStack.length - 1];
        setCurrentDoc(prev => ({ ...prev, content: lastState.content }));
        setHistoryStack(prev => prev.slice(0, -1));
    };

    const handleRollback = () => {
        // Simple rollback: clear current doc content if it was started in this session
        setCurrentDoc(prev => ({ ...prev, content: '' }));
        setHistoryStack([]);
        setExecutionState(prev => ({ ...prev, status: 'idle', liveUpdates: [] }));
    };

    const handleSelectHistory = (conv) => {
        // Simulation of restoring a past conversation
        setAgentStatus('Restoring...');
        setTimeout(() => {
            const mockDoc = {
                id: Date.now(),
                name: `${conv.title}.docx`,
                type: 'word',
                content: `# ${conv.title}\n\nThis document was restored from your history dated ${conv.date}.\n\nIt contains the previously executed expert standards and optimized logic.`
            };
            setCurrentDoc(mockDoc);
            setStandaloneDocs(prev => [...prev, mockDoc]);
            setAgentStatus('Ready');
        }, 1000);
    };

    // Intent Management (The Brain)
    const handleAgentIntent = async (intentData) => {
        // Clear any stale analysis view if a new generation/edit intent is coming in
        if (analyticsData) setAnalyticsData(null);

        // 1. Give IMMEDIATE feedback
        setAgentStatus('Analyzing...');
        setExecutionState(prev => ({
            ...prev,
            status: executionState.mode === 'fast' ? 'executing' : 'planning',
            liveUpdates: ['Getting everything ready for you...', 'Understanding your request...']
        }));

        try {
            // ANALYTICS: fire feature_started at the moment the user submits an intent.
            // feature_viewed fired separately on mount (not here) to preserve funnel separation.
            let feature = "doc_create";
            if (currentDoc?.id) feature = "doc_edit";
            const desc = (intentData.description || '').toLowerCase();
            if (desc.includes("analyze")) feature = "doc_analyze";
            else if (desc.includes("merge")) feature = "doc_merge";
            else if (desc.includes("summarize")) feature = "doc_summarize";
            else if (desc.includes("extract")) feature = "doc_data_extraction";

            import('../../utils/analyticsClient').then(({ logFeatureEvent }) => {
                logFeatureEvent(feature, 'feature_started');
            });
            // 2. Extract metadata locally or via AI if in fast mode
            // (Guided mode will now get metadata concurrently with the generation payload later)
            if (!intentData.metadata && intentData.description) {
                if (executionState.mode === 'fast') {
                    const meta = await docsAgentService.extractMetadata(intentData.description);
                    intentData.metadata = meta;
                    addLiveUpdate(`Analysis complete: Preparing ${meta.category} style.`);
                } else {
                    addLiveUpdate(`Just a moment: Designing the structure...`);
                }
            }

            // 3. Delegation logic
            const isModifyIntent = !!currentDoc && currentDoc.id;
            if (executionState.mode === 'guided') {
                setExecutionState(prev => ({
                    ...prev,
                    status: 'planning',
                    activeObject: intentData.object || prev.activeObject,
                    plan: {
                        goal: isModifyIntent ? `Edit: ${currentDoc.name}` : `Execute: ${intentData.description}`,
                        steps: isModifyIntent ? [
                            { label: 'Review your current document', status: 'pending' },
                            { label: 'Figure out what changes are needed', status: 'pending' },
                            { label: 'Apply the requested changes', status: 'pending' },
                            { label: 'Double-check everything looks right', status: 'pending' }
                        ] : [
                            { label: 'Understand your needs and gather information', status: 'pending' },
                            { label: 'Design the document layout', status: 'pending' },
                            { label: 'Add all the specific details', status: 'pending' },
                            { label: 'Make sure it matches our high standards', status: 'pending' }
                        ],
                        data: intentData
                    }
                }));
                setAgentStatus('Planning');
            } else {
                // Direct Execution Flow
                runDetailedExecution(intentData);
            }
        } catch (error) {
            console.error("Intent Processing Failed:", error);
            addLiveUpdate(`❌ Initialization error: ${error.message}`);
            setAgentStatus('Ready');
            setTimeout(() => setExecutionState(prev => ({ ...prev, status: 'idle' })), 3000);
        }
    };

    const approvePlan = () => {
        runDetailedExecution(executionState.plan.data);
    };

    const handleProjectCreated = async (project) => {
        setIsSidebarSyncing(true);
        try {
            const newProject = await docsAgentService.createProject(project);
            setProjects(prev => [newProject, ...prev]);
            setCurrentProject(newProject);
            setExecutionState(prev => ({
                ...prev,
                status: 'awaiting_input'
            }));
            setChatTrigger({
                id: Date.now(),
                text: `create the document under the ${project.name} with the details like-`,
                type: 'project',
                projectId: newProject.id
            });
            setActiveMobileScreen('chat');
        } catch (error) {
            console.error("Failed to create project:", error);
        } finally {
            setIsSidebarSyncing(false);
        }
    };

    const handleDocCreated = async () => {
        // DON'T create a document yet — just open the chat so the user
        // can describe what they want. The actual document (with its
        // AI-generated name) gets created in runDetailedExecution.
        setExecutionState(prev => ({
            ...prev,
            status: 'awaiting_input'
        }));
        setChatTrigger({
            id: Date.now(),
            text: ``,
            type: 'single'
        });
        setActiveMobileScreen('chat');
    };

    const openDocument = (doc) => {
        setAnalyticsData(null); // Clear analytics when viewing a specific doc
        setCurrentDoc(doc);
        setAgentStatus('Viewing');
        setExecutionState(prev => ({ ...prev, status: 'idle' }));

        // Find project for context if applicable
        const project = projects.find(p => p.documents.some(d => String(d.id) === String(doc.id)));
        if (project) {
            setCurrentProject(project);
        }
    };

    const openProject = (project) => {
        setCurrentProject(project);
        setCurrentDoc(null);
        setAgentStatus('Viewing Project');
        setExecutionState(prev => ({ ...prev, status: 'idle' }));
    };

    // Exit edit mode — clear active doc without deleting it
    const exitEditMode = () => {
        setCurrentDoc(null);
        setAgentStatus('Ready');
        setExecutionState(prev => ({ ...prev, status: 'idle' }));
    };

    // Handle doc metadata update from edit modal, or deletion (updatedDoc=null, deletedId provided)
    // Handle doc metadata update from edit modal, or deletion (updatedDoc=null, deletedId provided)
    const handleUpdateDoc = (updatedDoc, deletedId = null) => {
        if (!updatedDoc && deletedId) {
            // ── Deletion path ──
            setStandaloneDocs(prev => prev.filter(d => String(d.id || d._id) !== String(deletedId)));
            setProjects(prev =>
                prev.map(p => ({
                    ...p,
                    documents: (p.documents || []).filter(d => String(d.id || d._id) !== String(deletedId)),
                    docCount: Math.max(0, (p.docCount || 1) - 1)
                }))
            );
            if (currentDoc && String(currentDoc.id || currentDoc._id) === String(deletedId)) {
                setCurrentDoc(null);
            }
            return;
        }
        // ── Update path ──
        setStandaloneDocs(prev =>
            prev.map(d => (String(d.id || d._id) === String(updatedDoc.id || updatedDoc._id) ? { ...d, ...updatedDoc } : d))
        );
        setProjects(prev =>
            prev.map(p => ({
                ...p,
                documents: (p.documents || []).map(d =>
                    String(d.id || d._id) === String(updatedDoc.id || updatedDoc._id) ? { ...d, ...updatedDoc } : d
                )
            }))
        );
        if (currentDoc && String(currentDoc.id || currentDoc._id) === String(updatedDoc.id || updatedDoc._id)) {
            setCurrentDoc(prev => ({ ...prev, ...updatedDoc }));
        }
    };

    const startResizingLeft = () => {
        isResizingLeft.current = true;
        document.body.style.cursor = 'col-resize';
    };

    const startResizingRight = () => {
        isResizingRight.current = true;
        document.body.style.cursor = 'col-resize';
    };

    return (
        <div className="docs-agent-container" ref={containerRef}>
            {/* Global Status Indicator */}
            <div
                className="global-status"
                onMouseDown={handleStatusMouseDown}
                style={{
                    ...(statusPos ? {
                        left: `${statusPos.x}px`,
                        top: `${statusPos.y}px`,
                        transform: 'none',
                        position: 'fixed', /* Use fixed to stay relative to window */
                        cursor: 'grabbing'
                    } : { cursor: 'grab' })
                }}
            >
                <span className="status-dot"></span>
                <span className="status-text">{agentStatus}</span>
            </div>

            {/* Mobile Navigation */}
            <div className="mobile-nav">
                <button
                    onClick={() => setActiveMobileScreen('projects')}
                    className={`mobile-nav-btn ${activeMobileScreen === 'projects' ? 'active' : ''}`}
                >
                    Projects
                </button>
                <button
                    onClick={() => setActiveMobileScreen('execution')}
                    className={`mobile-nav-btn ${activeMobileScreen === 'execution' ? 'active' : ''}`}
                >
                    Work
                </button>
                <button
                    onClick={() => setActiveMobileScreen('chat')}
                    className={`mobile-nav-btn ${activeMobileScreen === 'chat' ? 'active' : ''}`}
                >
                    Chat
                </button>
            </div>

            {/* Left Panel: Projects & Docs */}
            <div
                className={`docs-panel left-panel ${activeMobileScreen === 'projects' ? 'active-mobile' : ''}`}
                style={{ flexBasis: window.innerWidth > 768 ? `${leftWidth}px` : '100%' }}
            >
                <ProjectsDocs
                    projects={projects}
                    standaloneDocs={standaloneDocs}
                    onOpenDoc={openDocument}
                    onOpenProject={openProject}
                    onUpdateDoc={handleUpdateDoc}
                    isSyncing={isSidebarSyncing}
                    activeDocId={currentDoc?.id}
                    activeProjectId={currentProject?.id}
                    selectedDocIds={selectedDocIds}
                    onToggleDocSelection={toggleDocSelection}
                />
            </div>

            <div className="docs-divider" onMouseDown={startResizingLeft} />

            {/* Center Panel: Live Execution */}
            <div
                className={`docs-panel center-panel ${activeMobileScreen === 'execution' ? 'active-mobile' : ''}`}
            >
                <LiveExecution
                    projects={projects}
                    executionState={executionState}
                    currentDoc={currentDoc}
                    analyticsData={analyticsData}
                    wordReportBuffer={wordReport.buffer}
                    wordReportName={wordReport.name}
                    pdfReportBuffer={wordReport.pdfBuffer}
                    pdfReportName={wordReport.pdfName}
                    liveUpdates={executionState.liveUpdates}
                    onProjectCreated={handleProjectCreated}
                    onDocCreated={handleDocCreated}
                    onApprovePlan={approvePlan}
                    onUpdateContent={(content) => setCurrentDoc(prev => ({ ...prev, content }))}
                    onCancelExecution={() => {
                        setExecutionState(prev => ({ ...prev, status: 'idle', plan: null }));
                        setAnalyticsData(null);
                        setWordReport({ buffer: null, name: null, pdfBuffer: null, pdfName: null });
                        setAgentStatus('Ready');
                    }}
                />
            </div>

            <div className="docs-divider" onMouseDown={startResizingRight} />

            {/* Right Panel: Nurotra Docs Chat */}
            <div
                className={`docs-panel right-panel ${activeMobileScreen === 'chat' ? 'active-mobile' : ''}`}
                style={{ flexBasis: window.innerWidth > 768 ? `${rightWidth}px` : '100%' }}
            >
                <DocsChat
                    initialTrigger={chatTrigger}
                    executionMode={executionState.mode}
                    liveUpdates={executionState.liveUpdates}
                    onSetMode={(mode) => setExecutionState(prev => ({ ...prev, mode }))}
                    onAgentIntent={handleAgentIntent}
                    isPaused={isPaused}
                    onTogglePause={() => {
                        setIsPaused(prev => {
                            const next = !prev;
                            isPausedRef.current = next;
                            console.log("Pause toggled to:", next);
                            return next;
                        });
                    }}
                    onInlineUndo={handleInlineUndo}
                    pastConversations={pastConversations}
                    onSelectHistory={handleSelectHistory}
                    currentDoc={currentDoc}
                    currentProject={currentProject}
                    selectedDocIds={selectedDocIds}
                    allDocs={allDocs}
                    onOpenDoc={openDocument}
                    onOpenProject={openProject}
                    onExitEditMode={exitEditMode}
                    revalReminders={revalReminders}
                    onDismissRevalReminder={() => setRevalReminders([])}
                    onAnalysisResult={handleAnalysisResult}
                />
            </div>
        </div>
    );
};

export default DocsAgentPage;
