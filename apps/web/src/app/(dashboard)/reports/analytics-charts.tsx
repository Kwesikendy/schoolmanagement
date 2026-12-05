'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export function AnalyticsCharts({
  enrollmentByClass,
  subjectPerformance,
  attendanceBreakdown,
  financeBreakdown,
}: {
  enrollmentByClass: Array<{ name: string; students: number }>;
  subjectPerformance: Array<{ subject: string; average: number }>;
  attendanceBreakdown: Array<{ status: string; count: number }>;
  financeBreakdown: Array<{ label: string; amount: number }>;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="neu-raised p-6">
        <h2 className="mb-1 text-base font-bold text-navy-950">Enrollment by Class</h2>
        <p className="mb-4 text-xs text-slate-600">Active students grouped by assigned class.</p>
        <div className="h-64 w-full">
          {enrollmentByClass.length === 0 ? (
            <p className="pt-20 text-center text-sm text-slate-500">No enrolled students yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={enrollmentByClass}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip />
                <Bar dataKey="students" fill="#1d4ed8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      <section className="neu-raised p-6">
        <h2 className="mb-1 text-base font-bold text-navy-950">Financial Position (GHS)</h2>
        <p className="mb-4 text-xs text-slate-600">Derived from invoices and verified payment ledger.</p>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={financeBreakdown}>
              <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#334155' }} />
              <YAxis tick={{ fontSize: 11, fill: '#334155' }} />
              <Tooltip />
              <Bar dataKey="amount" fill="#0f766e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="neu-raised p-6">
        <h2 className="mb-1 text-base font-bold text-navy-950">Attendance Status Distribution</h2>
        <p className="mb-4 text-xs text-slate-600">Recorded marks across all attendance sessions.</p>
        <div className="h-64 w-full">
          {attendanceBreakdown.length === 0 ? (
            <p className="pt-20 text-center text-sm text-slate-500">No attendance marks recorded yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={attendanceBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#112240" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      <section className="neu-raised p-6">
        <h2 className="mb-1 text-base font-bold text-navy-950">Average Score by Subject (%)</h2>
        <p className="mb-4 text-xs text-slate-600">Mean weighted score across recorded examinations.</p>
        <div className="h-64 w-full">
          {subjectPerformance.length === 0 ? (
            <p className="pt-20 text-center text-sm text-slate-500">No examination scores recorded yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjectPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip />
                <Bar dataKey="average" fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>
    </div>
  );
}
