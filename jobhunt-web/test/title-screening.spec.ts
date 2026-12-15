import { describe, expect, it } from 'vitest';
import { screenTitle } from '../src/title-screening';

describe('title screening', () => {
  it.each([
    ['Junior Backend Engineer', 'early_career'],
    ['Jr. Platform Engineer', 'early_career'],
    ['Sales Engineer (Entry-Level)', 'early_career'],
    ['Software Engineer — graduate level', 'early_career'],
    ['Software Engineer Grad 2027', 'early_career'],
    ['New Grad, Cloud Engineer', 'early_career'],
    ['Engineering Intern', 'early_career'],
    ['Sales Development Representative (Internship)', 'early_career'],
    ['Manager, Site Reliability Engineer', 'management'],
    ['Engineering Manager - Developer Tools', 'management'],
    ['Technical Account Manager', 'management'],
    ['Director of Engineering', 'management'],
    ['VP, Infrastructure', 'management'],
    ['Head of Platform', 'management'],
    ['Senior Enterprise Account Executive', 'sales'],
    ['Sales Development Representative', 'sales'],
    ['Business Development Representative', 'sales'],
    ['Account Development Representative', 'sales'],
    ['Principal Presales Architect', 'sales_engineering'],
    ['Pre Sales Consultant', 'sales_engineering'],
    ['Senior Pre–Sales Systems Engineer', 'sales_engineering'],
    ['Staff Sales Engineer, Enterprise', 'sales_engineering'],
    ['Sales Systems Engineer II', 'sales_engineering'],
    ['  ＳＡＬＥＳ\t System   Engineer ', 'sales_engineering'],
  ])('excludes %s with a stable reason', (title, reason) => {
    expect(screenTitle(title)).toEqual({ decision: 'exclude', reason });
  });

  it.each([
    'Software Engineer II', 'Software Engineer III', 'Software Engineer 2', 'Software Engineer 3',
    'Sr. Software Engineer I', 'Software Engineer I', 'Software Engineer', 'Associate Backend Engineer',
    'Intermediate Backend Engineer', 'Principal Engineer', 'Member of Technical Staff',
    'Technical Lead, Infrastructure', 'Lead Software Engineer', 'Staff SRE',
    'AI Engineer, Internal Tools', 'Staff Vulnerability Management Engineer',
    'Software Engineer, Password Manager', 'Principal Developer — Account Management',
    'Platform Engineer (Sales Engineering)', 'Software Engineer | Sales Engineer Tools',
    'Backend Engineer; Pre-Sales Automation', 'Developer - Account Executive Tools',
    'Senior Sales Compensation Engineer', 'Sales Platform Engineer', 'Solutions Engineer',
    'Senior Engineer, Graduate Programs', 'Graduate Lead', 'Junior to Intermediate Engineer',
    'Software Engineer Ⅱ, Intern Mentorship', 'Product Designer', 'Recruiter',
    '', '   ', null, undefined,
  ])('retains %s for assessment', title => {
    expect(screenTitle(title)).toEqual({ decision: 'retain', reason: null });
  });
});
