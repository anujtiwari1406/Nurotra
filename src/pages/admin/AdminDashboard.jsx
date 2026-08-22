import React, { useEffect, useState, useCallback } from "react";
import Sidebar from "../../components/Sidebar";
import BackgroundEffects from "../../components/BackgroundEffects";
import { useLocation } from "react-router-dom";
import { adminService } from "../../services/apiService"; // Make sure to extend this if needed
import "../../styles/dashboard.css";
import "../../styles/admin.css";

// Shared Components (Phase 1)
import MetricDrilldownCard from "../../components/admin/MetricDrilldownCard";
import PaginatedTable from "../../components/admin/PaginatedTable";
import FunnelVisualizer from "../../components/admin/FunnelVisualizer";
import UserTimeline from "../../components/admin/UserTimeline";

export default function AdminDashboard() {
    const location = useLocation();
    
    // Determine active panel from route: /admin/overview, /admin/users, /admin/sessions, /admin/workflows
    const pathParts = location.pathname.split('/');
    const activeTab = pathParts[2] || "overview";

    // Global loading and error state
    const [loading, setLoading] = useState(false);
    // Data states
    const [overviewData, setOverviewData] = useState(null);
    const [orgsData, setOrgsData] = useState([]);
    const [usersData, setUsersData] = useState([]);
    const [cohortsData, setCohortsData] = useState([]);
    const [sessionsData, setSessionsData] = useState([]);
    const [commandsData, setCommandsData] = useState([]);
    const [workflowsData, setWorkflowsData] = useState([]);
    const [agentsData, setAgentsData] = useState([]);
    const [multiAgentCombinations, setMultiAgentCombinations] = useState([]);
    const [multiAgentSequences, setMultiAgentSequences] = useState([]);
    const [featuresData, setFeaturesData] = useState([]);
    const [featureFunnelData, setFeatureFunnelData] = useState([]);
    const [selectedFeature, setSelectedFeature] = useState("");
    const [engagementData, setEngagementData] = useState(null);
    const [outcomesData, setOutcomesData] = useState(null);
    const [timeSavedData, setTimeSavedData] = useState(null);
    const [feedbackData, setFeedbackData] = useState([]);
    const [feedbackStatsData, setFeedbackStatsData] = useState(null);
    const [errorsData, setErrorsData] = useState(null);

    useEffect(() => {
        const loadData = async () => {
            setLoading(true);
            try {
                // Determine what to fetch based on activeTab
                if (activeTab === "overview") {
                    const res = await adminService.get('/analytics/evidence');
                    setOverviewData(res.data);
                } else if (activeTab === "organizations") {
                    const res = await adminService.get('/analytics/organizations');
                    setOrgsData(res.data.organizations || []);
                } else if (activeTab === "users") {
                    const res = await adminService.get('/analytics/users');
                    setUsersData(res.data.users || []);
                } else if (activeTab === "engagement") {
                    const res = await adminService.get('/analytics/engagement');
                    setEngagementData(res.data);
                } else if (activeTab === "cohorts") {
                    const res = await adminService.get('/analytics/cohorts');
                    setCohortsData(res.data.cohorts || []);
                } else if (activeTab === "commands") {
                    const res = await adminService.get('/analytics/evidence');
                    setCommandsData(res.data.commandProductivity ? [res.data.commandProductivity] : []);
                } else if (activeTab === "sessions") {
                    const res = await adminService.get('/analytics/sessions');
                    setSessionsData(res.data.sessions || []);
                } else if (activeTab === "workflows" || activeTab === "ai-workforce") {
                    const res = await adminService.get('/analytics/evidence');
                    setWorkflowsData(res.data.actualWork ? [res.data.actualWork] : []);
                    setAgentsData(res.data.agenticEvidence ? res.data.agenticEvidence.agentSuccessRates : []);
                } else if (activeTab === "multi-agent") {
                    const res = await adminService.get('/analytics/multi-agent');
                    setMultiAgentCombinations(res.data.combinations || []);
                    setMultiAgentSequences(res.data.sequences || []);
                } else if (activeTab === "features") {
                    const url = selectedFeature ? `/analytics/features?feature=${encodeURIComponent(selectedFeature)}` : '/analytics/features';
                    const res = await adminService.get(url);
                    setFeaturesData(res.data.usage || []);
                    setFeatureFunnelData(res.data.funnel || []);
                } else if (activeTab === "outcomes-time-saved") {
                    const [oRes, tRes] = await Promise.all([
                        adminService.get('/analytics/outcomes'),
                        adminService.get('/analytics/time-saved')
                    ]);
                    setOutcomesData(oRes.data);
                    setTimeSavedData(tRes.data);
                } else if (activeTab === "feedback") {
                    const [fList, fStats] = await Promise.all([
                        adminService.get('/analytics/feedback'),
                        adminService.get('/analytics/feedback/stats')
                    ]);
                    setFeedbackData(fList.data.feedback || []);
                    setFeedbackStatsData(fStats.data);
                } else if (activeTab === "errors") {
                    const res = await adminService.get('/analytics/errors/stats');
                    setErrorsData(res.data);
                }
            } catch (err) {
                console.error(err);
                setError("Failed to load data for " + activeTab);
            } finally {
                setLoading(false);
            }
        };
        loadData();
    }, [activeTab, selectedFeature]);

    const renderOverviewTab = () => (
        <div className="analytics-view">
            <h2>Platform Evidence Snapshot</h2>
            <div className="analytics-grid-three">
                <MetricDrilldownCard title="Activated Users" metric={overviewData?.productAdoption?.activatedUsers || 0} change="-" />
                <MetricDrilldownCard title="Workflows Completed" metric={overviewData?.actualWork?.workflowsCompleted || 0} change="-" />
                <MetricDrilldownCard title="Time Saved" metric={`${Math.round((overviewData?.userValue?.totalTimeSavedMs || 0) / 60000)} mins`} change="-" />
            </div>
            
            <div className="funnel-container" style={{ marginTop: '2rem' }}>
                <h3>Lifecycle Funnel</h3>
                <FunnelVisualizer steps={overviewData?.funnel || []} />
            </div>
        </div>
    );

    const renderUsersTab = () => (
        <div className="admin-table-container">
            <h2>User Base & Registered Accounts ({usersData.length})</h2>
            <PaginatedTable 
                columns={[
                    { header: "User Email", accessor: "email" },
                    { header: "Role", accessor: "role" },
                    { header: "Lifecycle Stage", accessor: (row) => row.nurotraLifecycle || "registered" },
                    { header: "Onboarding Status", accessor: (row) => row.onboarding_completed ? "✅ Completed" : "⏳ Pending" },
                    { header: "Joined Date", accessor: (row) => row.createdAt ? new Date(row.createdAt).toLocaleDateString() : "-" }
                ]}
                data={usersData} 
                onPageChange={() => {}}
                loading={loading}
            />
        </div>
    );

    const renderSessionsTab = () => (
        <div className="admin-table-container">
            <h2>Session Monitoring</h2>
            <PaginatedTable 
                columns={[
                    { header: "User ID", accessor: "userId" },
                    { header: "Start Time", accessor: "startTime" },
                    { header: "Duration (ms)", accessor: "durationMs" },
                    { header: "Status", accessor: "status" }
                ]}
                data={sessionsData} 
                onPageChange={() => {}}
                loading={loading}
            />
        </div>
    );

    const renderWorkflowsTab = () => (
        <div className="admin-table-container">
            <h2>Agent Executions & Workflows</h2>
            <PaginatedTable 
                columns={[
                    { header: "Total Workflows", accessor: "workflowsTotal" },
                    { header: "Completed", accessor: "workflowsCompleted" },
                    { header: "Commands Total", accessor: "commandsTotal" }
                ]}
                data={workflowsData} 
                onPageChange={() => {}}
                loading={loading}
            />
        </div>
    );

    const renderOrganizationsTab = () => (
        <div className="admin-table-container">
            <h2>Organizations & Universities</h2>
            <p>Tracking institutional traction and enterprise adoption.</p>
            <PaginatedTable 
                columns={[
                    { header: "Organization", accessor: "organization" },
                    { header: "User Count", accessor: "userCount" },
                    { header: "Total Workflows", accessor: "totalWorkflows" },
                    { header: "Success Rate (%)", accessor: "retention" }
                ]}
                data={orgsData} 
                onPageChange={() => {}} 
                loading={loading} 
            />
        </div>
    );

    const renderCohortsTab = () => (
        <div className="admin-table-container">
            <h2>Registration Cohorts (Weekly)</h2>
            <p>Tracking long-term retention of users grouped by registration week.</p>
            <PaginatedTable 
                columns={[
                    { header: "Cohort", accessor: "cohort" },
                    { header: "Registered", accessor: "registered" },
                    { header: "D1", accessor: (row) => row.retention?.D1 },
                    { header: "D7", accessor: (row) => row.retention?.D7 },
                    { header: "D14", accessor: (row) => row.retention?.D14 },
                    { header: "D30", accessor: (row) => row.retention?.D30 }
                ]}
                data={cohortsData} 
                onPageChange={() => {}} 
                loading={loading} 
            />
        </div>
    );

    const renderCommandsTab = () => (
        <div className="admin-table-container">
            <h2>Commands Intelligence</h2>
            <p>Raw user intents before agent orchestration.</p>
            <PaginatedTable columns={[]} data={commandsData} onPageChange={() => {}} loading={loading} />
        </div>
    );

    const renderAgentsTab = () => (
        <div className="admin-table-container">
            <h2>AI Workforce Performance</h2>
            <p>Granular breakdown of executions, duration, and success rate per agent.</p>
            <PaginatedTable 
                columns={[
                    { header: "Agent Type", accessor: "agentType" },
                    { header: "Success Rate", accessor: "successRate" }
                ]}
                data={agentsData} 
                onPageChange={() => {}} 
                loading={loading} 
            />
        </div>
    );

    const renderMultiAgentTab = () => (
        <div className="admin-table-container">
            <h2>Multi-Agent Coordination</h2>
            <p>Ordered execution paths and most common agent combinations.</p>
            
            <h3 style={{ marginTop: '2rem' }}>Ordered Execution Sequences</h3>
            <PaginatedTable 
                columns={[
                    { header: "Agent Sequence", accessor: (row) => row.sequence?.join(" → ") },
                    { header: "Execution Count", accessor: "count" }
                ]}
                data={multiAgentSequences} 
                onPageChange={() => {}} 
                loading={loading} 
            />

            <h3 style={{ marginTop: '2rem' }}>Top Agent Combinations (Unordered)</h3>
            <PaginatedTable 
                columns={[
                    { header: "Agents Involved", accessor: (row) => row.agents?.join(" + ") },
                    { header: "Workflow Count", accessor: "count" }
                ]}
                data={multiAgentCombinations} 
                onPageChange={() => {}} 
                loading={loading} 
            />
        </div>
    );

    const renderFeaturesTab = () => (
        <div className="admin-table-container">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <div>
                    <h2>Feature Intelligence</h2>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>Aggregate and per-feature conversion funnel & usage statistics.</p>
                </div>
                <div>
                    <label style={{ marginRight: '8px', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Filter Funnel by Feature: </label>
                    <select 
                        value={selectedFeature} 
                        onChange={(e) => setSelectedFeature(e.target.value)}
                        style={{ padding: '6px 12px', borderRadius: '6px', background: 'var(--card-bg, #1e293b)', color: '#fff', border: '1px solid #334155' }}
                    >
                        <option value="">All Features (Aggregate)</option>
                        {featuresData.map(f => (
                            <option key={f.feature} value={f.feature}>{f.feature}</option>
                        ))}
                    </select>
                </div>
            </div>
            
            <div className="funnel-container" style={{ margin: '2rem 0' }}>
                <h3>Feature Funnel {selectedFeature ? `(${selectedFeature})` : "(Aggregate)"}</h3>
                <FunnelVisualizer data={featureFunnelData} steps={featureFunnelData} />
            </div>

            <h3 style={{ marginTop: '2rem' }}>Feature Usage (Canonical Taxonomy)</h3>
            <PaginatedTable 
                columns={[
                    { header: "Feature Name", accessor: "feature" },
                    { header: "Total Uses", accessor: "totalUses" },
                    { header: "Unique Users", accessor: "uniqueUsers" },
                    { header: "Repeat Users", accessor: "repeatUsers" },
                    { header: "Successful Uses", accessor: "successfulUses" },
                    { header: "Last Used", accessor: (row) => row.lastUsedDate ? new Date(row.lastUsedDate).toLocaleDateString() : "Never" }
                ]}
                data={featuresData} 
                onPageChange={() => {}} 
                loading={loading} 
            />
        </div>
    );

    const renderEngagementTab = () => (
        <div className="analytics-view">
            <h2>User Engagement & Active Users</h2>
            <div className="analytics-grid-three" style={{ marginBottom: '2rem' }}>
                <MetricDrilldownCard title="Daily Active Users (DAU)" metric={engagementData?.dau || 0} change="-" />
                <MetricDrilldownCard title="Weekly Active Users (WAU)" metric={engagementData?.wau || 0} change="-" />
                <MetricDrilldownCard title="Monthly Active Users (MAU)" metric={engagementData?.mau || 0} change="-" />
                <MetricDrilldownCard title="DAU / MAU Stickiness" metric={`${engagementData?.stickiness || 0}%`} change="-" />
            </div>
        </div>
    );

    const renderOutcomesTimeSavedTab = () => (
        <div className="admin-table-container">
            <h2>Outcomes & Time Saved Rollups</h2>
            <div className="analytics-grid-three" style={{ marginBottom: '2rem' }}>
                <MetricDrilldownCard title="Total Time Saved" metric={`${Math.round((timeSavedData?.totalTimeSavedMs || 0) / 60000)} mins`} change="-" />
                <MetricDrilldownCard title="Avg Time Saved / Workflow" metric={`${Math.round((timeSavedData?.avgTimeSavedMs || 0) / 1000)}s`} change="-" />
                <MetricDrilldownCard title="Output Reuse Rate" metric={`${outcomesData?.outcomes?.outputReuseRate || 0}%`} change="-" />
            </div>

            <h3>Time Saved by Agent Type</h3>
            <PaginatedTable 
                columns={[
                    { header: "Agent Type", accessor: "agentType" },
                    { header: "Total Time Saved (ms)", accessor: "totalMs" },
                    { header: "Executions Count", accessor: "count" }
                ]}
                data={timeSavedData?.byAgent || []} 
                onPageChange={() => {}} 
                loading={loading} 
            />
        </div>
    );

    const renderFeedbackTab = () => (
        <div className="admin-table-container">
            <h2>User Feedback & Segmented Ratings</h2>
            <div className="analytics-grid-three" style={{ marginBottom: '2rem' }}>
                <MetricDrilldownCard title="Average Rating" metric={`${feedbackStatsData?.averageRating || 0} / 5.0`} change="-" />
                <MetricDrilldownCard title="Total Submissions" metric={feedbackStatsData?.totalSubmissions || 0} change="-" />
            </div>

            <h3 style={{ marginTop: '2rem' }}>Ratings by Agent</h3>
            <PaginatedTable 
                columns={[
                    { header: "Agent Type", accessor: "agentType" },
                    { header: "Avg Rating", accessor: "avgRating" },
                    { header: "Submissions", accessor: "count" }
                ]}
                data={feedbackStatsData?.byAgent || []} 
                onPageChange={() => {}} 
                loading={loading} 
            />

            <h3 style={{ marginTop: '2rem' }}>Recent Complaints / Low Ratings (≤ 2 Stars)</h3>
            <PaginatedTable 
                columns={[
                    { header: "User", accessor: "user" },
                    { header: "User Type", accessor: "userType" },
                    { header: "Rating", accessor: "rating" },
                    { header: "Agent", accessor: "agentType" },
                    { header: "Feedback Text", accessor: "feedbackText" },
                    { header: "Tags", accessor: (row) => row.tags?.join(", ") }
                ]}
                data={feedbackStatsData?.lowRatingComplaints || []} 
                onPageChange={() => {}} 
                loading={loading} 
            />
        </div>
    );

    const renderErrorsTab = () => (
        <div className="admin-table-container">
            <h2>System Errors & Reliability Metrics</h2>
            <div className="analytics-grid-three" style={{ marginBottom: '2rem' }}>
                <MetricDrilldownCard title="Error Rate" metric={`${errorsData?.errorRate || 0}%`} change="-" />
                <MetricDrilldownCard title="Retry Rate" metric={`${errorsData?.retryRate || 0}%`} change="-" />
                <MetricDrilldownCard title="Recovery Rate" metric={`${errorsData?.recoveryRate || 0}%`} change="-" />
                <MetricDrilldownCard title="Method Switched Count" metric={errorsData?.methodSwitchedCount || 0} change="-" />
            </div>

            <h3 style={{ marginTop: '2rem' }}>Top Failed Execution Errors</h3>
            <PaginatedTable 
                columns={[
                    { header: "Error Message", accessor: "message" },
                    { header: "Agent Type", accessor: "agentType" },
                    { header: "Failed Step", accessor: "stepLabel" },
                    { header: "Count", accessor: "count" }
                ]}
                data={errorsData?.mostCommonErrors || []} 
                onPageChange={() => {}} 
                loading={loading} 
            />
        </div>
    );

    const titleMap = {
        overview: "Platform Overview",
        organizations: "Organizations & Universities",
        users: "User Base & Adoption",
        engagement: "Engagement & Active Users",
        cohorts: "Registration Cohorts & Retention",
        sessions: "Session Intelligence",
        commands: "Command Intelligence",
        workflows: "Agent Workflows",
        "ai-workforce": "AI Workforce",
        "multi-agent": "Multi-Agent Coordination",
        features: "Features",
        "outcomes-time-saved": "Outcomes & Time Saved",
        feedback: "User Feedback",
        errors: "System Errors & Reliability"
    };

    return (
        <div className="influencer-dashboard">
            <BackgroundEffects />
            <Sidebar role="admin" />

            <div className="influencer-main no-header">
                <div className="admin-dashboard-container">
                    <div className="admin-view-header">
                        <h1>{titleMap[activeTab] || "Platform Overview"}</h1>
                        <p className="text-gray">Nurotra Product Evidence Engine</p>
                    </div>

                    <div className="admin-content-area" style={{ padding: '20px 0' }}>
                        {activeTab === "overview" && renderOverviewTab()}
                        {activeTab === "organizations" && renderOrganizationsTab()}
                        {activeTab === "users" && renderUsersTab()}
                        {activeTab === "engagement" && renderEngagementTab()}
                        {activeTab === "cohorts" && renderCohortsTab()}
                        {activeTab === "sessions" && renderSessionsTab()}
                        {activeTab === "commands" && renderCommandsTab()}
                        {activeTab === "workflows" && renderWorkflowsTab()}
                        {activeTab === "ai-workforce" && renderAgentsTab()}
                        {activeTab === "multi-agent" && renderMultiAgentTab()}
                        {activeTab === "features" && renderFeaturesTab()}
                        {activeTab === "outcomes-time-saved" && renderOutcomesTimeSavedTab()}
                        {activeTab === "feedback" && renderFeedbackTab()}
                        {activeTab === "errors" && renderErrorsTab()}
                    </div>
                </div>
            </div>
        </div>
    );
}
